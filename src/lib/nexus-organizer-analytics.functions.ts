import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireNexusOrganizer } from "./nexus-auth.middleware";
import { getNexusAdmin, failDb, selectAllPages } from "./nexus-admin.server";
import { todayInMexicoStr, mondayOfWeek, toLocalDateStr } from "./utils";
import type { TablesInsert } from "./database.types";
import type { TournamentStatus } from "./nexus-admin-shared";

import {
  PLAYER_STATUSES,
  cameBack,
  lostDate,
  playerStatus,
  returnCohorts,
  type PlayerStatus,
} from "./player-status";
import { countsForLeague, LEAGUE_COUNTED_STATUSES } from "./league-assignment";

function getWeekRanges(start: Date, end: Date): Array<{ start: Date; end: Date }> {
  const weeks: Array<{ start: Date; end: Date }> = [];
  let cur = mondayOfWeek(start);
  while (cur <= end) {
    const weekEnd = new Date(cur);
    weekEnd.setDate(weekEnd.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);
    weeks.push({ start: new Date(cur), end: weekEnd });
    cur = new Date(cur);
    cur.setDate(cur.getDate() + 7);
  }
  return weeks;
}

export const getStorePageViewAnalytics = createServerFn({ method: "POST" })
  .middleware([requireNexusOrganizer])
  .inputValidator((d: { store_id?: string; days?: number }) =>
    z
      .object({
        store_id: z.string().uuid().optional(),
        days: z.number().int().min(1).max(365).default(30),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { admin, player } = context;

    let storeId = player.home_store_id;
    if (data.store_id) {
      if (player.role === "admin") {
        storeId = data.store_id;
      } else if (data.store_id !== player.home_store_id) {
        throw new Error("No tienes permiso para ver analytics de esta tienda");
      }
    }
    if (!storeId) {
      throw new Error("Esta tienda no tiene página pública registrada aún");
    }

    const since = new Date();
    since.setDate(since.getDate() - data.days);
    const sinceIso = since.toISOString();

    // Conteos en la base (head + count), no filas: sin el tope de 1000 de PostgREST.
    const pageViews = (section: string) =>
      admin
        .from("store_page_views")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .eq("section", section)
        .gte("viewed_at", sinceIso);
    const promoEvents = (kind: "view" | "click") =>
      admin
        .from("store_promo_events")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .eq("kind", kind)
        .gte("occurred_at", sinceIso);

    const results = await Promise.all([
      pageViews("profile"),
      pageViews("calendario"),
      pageViews("liga_interna"),
      promoEvents("view"),
      promoEvents("click"),
    ]);
    for (const r of results) if (r.error) failDb(r.error);
    const [profile, calendario, ligaInterna, promoViews, promoClicks] = results.map(
      (r) => r.count ?? 0,
    );

    return {
      days: data.days,
      profile_views: profile,
      promo_views: promoViews,
      promo_clicks: promoClicks,
      by_section: [
        { section: "profile", label: "Perfil de tienda", views: profile },
        { section: "calendario", label: "Calendario", views: calendario },
        { section: "liga_interna", label: "Liga interna / leaderboard", views: ligaInterna },
      ],
    };
  });

export const getStoreAnalytics = createServerFn({ method: "POST" })
  .middleware([requireNexusOrganizer])
  .inputValidator(
    (d: {
      store_id?: string;
      date_from?: string;
      date_to?: string;
      game_id?: string;
      league_id?: string | null;
    }) =>
      z
        .object({
          store_id: z.string().uuid().optional(),
          date_from: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
          date_to: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
          game_id: z.string().uuid().optional(),
          // undefined/null = Circuito Nacional (league_id IS NULL, default histórico);
          // uuid = esa liga interna específica. Épica 4: nunca se mezclan.
          league_id: z.string().uuid().nullable().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { admin, player } = context;

    // Scope: organizer can only query their own store; admin can pass any store_id
    let storeId = player.home_store_id;
    if (data.store_id) {
      if (player.role === "admin") {
        storeId = data.store_id;
      } else if (data.store_id !== player.home_store_id) {
        throw new Error("No tienes permiso para ver analytics de esta tienda");
      }
    }
    if (!storeId) {
      throw new Error("Tu cuenta no tiene una tienda asignada");
    }

    // Date range: default = first tournament of store -> today
    const today = new Date();
    today.setHours(23, 59, 59, 999);

    let rangeStart: Date;
    // Fin del rango = día de México (el server de Cloudflare corre en UTC).
    const rangeEnd = new Date((data.date_to ?? todayInMexicoStr()) + "T23:59:59");

    if (data.date_from) {
      rangeStart = new Date(data.date_from + "T00:00:00");
    } else {
      const { data: firstT } = await admin
        .from("tournaments")
        .select("tournament_date")
        .eq("store_id", storeId)
        .order("tournament_date", { ascending: true })
        .limit(1)
        .maybeSingle();
      rangeStart = firstT?.tournament_date
        ? new Date(firstT.tournament_date + "T00:00:00")
        : new Date(today.getFullYear(), today.getMonth(), 1);
    }

    // Épica 4: Circuito Nacional y ligas internas se analizan por separado —
    // nunca se combinan sus jugadores/torneos en la misma métrica.
    const { data: activeLeagues } = await admin
      .from("store_leagues")
      .select("id, name")
      .eq("store_id", storeId)
      .eq("status", "active")
      .order("name");

    // Circuito: league_id null y aprobado/publicado. Liga X: todo torneo vinculado a X en
    // store_league_tournaments (también los del circuito), contado desde que se sube.
    let tournamentsInStore: Array<{ id: string; tournament_date: string; game_id: string }>;
    let pendingReview = 0;
    if (data.league_id) {
      const { data: links, error: le } = await admin
        .from("store_league_tournaments")
        .select("tournament_id")
        .eq("league_id", data.league_id);
      if (le) failDb(le);
      const linkedIds = (links ?? []).map((l) => l.tournament_id);
      const { data: rows, error: te } = linkedIds.length
        ? await admin
            .from("tournaments")
            .select("id, tournament_date, game_id, status, rejection_reason")
            .eq("store_id", storeId)
            .in("id", linkedIds)
            .in("status", [...LEAGUE_COUNTED_STATUSES])
        : { data: [], error: null };
      if (te) failDb(te);
      tournamentsInStore = (rows ?? []).filter(countsForLeague);
    } else {
      const { data: rows, error: te } = await admin
        .from("tournaments")
        .select("id, tournament_date, game_id")
        .eq("store_id", storeId)
        .in("status", ["APPROVED", "PUBLISHED"])
        .is("league_id", null);
      if (te) failDb(te);
      tournamentsInStore = rows ?? [];

      // Subidos y aún en revisión: no cuentan todavía, pero el organizador debe saber que faltan.
      let pendingQuery = admin
        .from("tournaments")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .eq("status", "DRAFT")
        .is("rejection_reason", null)
        .is("league_id", null)
        .gte("tournament_date", toLocalDateStr(rangeStart))
        .lte("tournament_date", toLocalDateStr(rangeEnd));
      if (data.game_id) pendingQuery = pendingQuery.eq("game_id", data.game_id);
      const { count, error: pe } = await pendingQuery;
      if (pe) failDb(pe);
      pendingReview = count ?? 0;
    }

    const tournamentIds = (tournamentsInStore ?? []).map((t) => t.id);
    const tournamentMap = new Map((tournamentsInStore ?? []).map((t) => [t.id, t]));

    // Todos los resultados de la tienda, paginados (sin el tope de 1000) y filtrados por la
    // tienda en la base en vez de mandar una lista enorme de IDs; luego, solo los del alcance.
    const allResults = tournamentIds.length
      ? (
          await selectAllPages<{
            player_id: string;
            tournament_id: string;
            points_earned: number | null;
            rank: number;
          }>((from, to) =>
            admin
              .from("tournament_results")
              .select("player_id, tournament_id, points_earned, rank, tournaments!inner(store_id)")
              .eq("tournaments.store_id", storeId)
              .order("id")
              .range(from, to),
          )
        ).filter((r) => tournamentMap.has(r.tournament_id))
      : [];

    // Build per-player list of tournament dates (all-time, for inactivity calc)
    let playerDatesAll = new Map<string, string[]>();
    for (const r of allResults ?? []) {
      const t = tournamentMap.get(r.tournament_id);
      if (!t) continue;
      const arr = playerDatesAll.get(r.player_id) ?? [];
      arr.push(t.tournament_date);
      playerDatesAll.set(r.player_id, arr);
    }
    for (const arr of playerDatesAll.values()) arr.sort();

    const playerIds = Array.from(playerDatesAll.keys());
    const { data: playersData } = playerIds.length
      ? await admin.from("players").select("id, geek_tag").in("id", playerIds)
      : { data: [] as Array<{ id: string; geek_tag: string }> };
    const geekTagMap = new Map((playersData ?? []).map((p) => [p.id, p.geek_tag]));

    // gameBreakdown is computed below from the unfiltered allResults/tournamentMap so
    // the TCG tabs always show every game in the store. The filter for game_id is
    // applied AFTER gameBreakdown, replacing playerDatesAll for all downstream metrics.

    // ---------- 1. Total players in range (computed AFTER possible game_id filter) ----------
    const computePlayersInRange = () => {
      const s = new Set<string>();
      for (const [pid, dates] of playerDatesAll.entries()) {
        const inRange = dates.some((d) => {
          const dt = new Date(d + "T12:00:00");
          return dt >= rangeStart && dt <= rangeEnd;
        });
        if (inRange) s.add(pid);
      }
      return s;
    };
    let playersInRange = computePlayersInRange();

    // ---------- 2. Breakdown by TCG (only games in store_schedules) ----------
    const { data: schedules } = await admin
      .from("store_schedules")
      .select("game_id, games(id, name)")
      .eq("store_id", storeId);
    const storeGameIds = Array.from(new Set((schedules ?? []).map((s: any) => s.game_id)));
    const gameNameMap = new Map(
      (schedules ?? []).map((s: any) => [s.game_id, s.games?.name ?? "—"]),
    );

    const gameBreakdown = storeGameIds.map((gameId) => {
      const players = new Set<string>();
      let totalEntries = 0;
      for (const r of allResults ?? []) {
        const t = tournamentMap.get(r.tournament_id);
        if (!t || t.game_id !== gameId) continue;
        const dt = new Date(t.tournament_date + "T12:00:00");
        if (dt >= rangeStart && dt <= rangeEnd) {
          players.add(r.player_id);
          totalEntries++;
        }
      }
      return {
        game_id: gameId,
        game_name: gameNameMap.get(gameId) ?? "—",
        players: players.size,
        total_entries: totalEntries,
      };
    });

    // If filtering by game_id, rebuild playerDatesAll using only that game's tournaments.
    // gameBreakdown above intentionally stays unfiltered so the tabs always show every TCG.
    if (data.game_id) {
      const filtered = new Map<string, string[]>();
      for (const r of allResults ?? []) {
        const t = tournamentMap.get(r.tournament_id);
        if (!t || t.game_id !== data.game_id) continue;
        const arr = filtered.get(r.player_id) ?? [];
        arr.push(t.tournament_date);
        filtered.set(r.player_id, arr);
      }
      for (const arr of filtered.values()) arr.sort();
      playerDatesAll = filtered;
      playersInRange = computePlayersInRange();
    }

    // Total attendance = suma de inscripciones (no jugadores únicos), respetando
    // el filtro de game_id ya aplicado a allResults/tournamentMap arriba.
    const resultsInGame = data.game_id
      ? (allResults ?? []).filter(
          (r) => tournamentMap.get(r.tournament_id)?.game_id === data.game_id,
        )
      : (allResults ?? []);

    // ---------- 3. Attendance trend (weekly) ----------
    // playerDatesAll ya trae TODO el historial del jugador en esta tienda (sin
    // filtro de rango, solo de liga/TCG), así que su primera fecha ahí mismo
    // es su "primera vez" — no hace falta otra query para nuevo vs recurrente.
    const firstDateByPlayer = new Map<string, string>();
    for (const [pid, dates] of playerDatesAll.entries()) {
      if (dates[0]) firstDateByPlayer.set(pid, dates[0]);
    }

    const weeks = getWeekRanges(rangeStart, rangeEnd);

    // Jugadores "perdidos" por semana (barra negativa): un jugador se cuenta
    // UNA sola vez, en la semana del 3.er torneo de la tienda que se pierde tras su
    // última visita — la misma regla que "por recuperar" (player-status.ts).
    const todayStr = todayInMexicoStr();
    const storeDates = (tournamentsInStore ?? [])
      .filter((t) => !data.game_id || t.game_id === data.game_id)
      .map((t) => t.tournament_date);
    const churnedCountByWeekIndex = new Array(weeks.length).fill(0);
    for (const dates of playerDatesAll.values()) {
      const lost = lostDate(dates, storeDates, todayStr);
      if (!lost) continue;
      const lostDt = new Date(lost + "T12:00:00");
      const weekIdx = weeks.findIndex((w) => lostDt >= w.start && lostDt <= w.end);
      if (weekIdx >= 0) churnedCountByWeekIndex[weekIdx]++;
    }

    const attendanceTrend = weeks.map((w, wIdx) => {
      const players = new Set<string>();
      let newPlayers = 0;
      let returningPlayers = 0;
      for (const [pid, dates] of playerDatesAll.entries()) {
        const has = dates.some((d) => {
          const dt = new Date(d + "T12:00:00");
          return dt >= w.start && dt <= w.end;
        });
        if (has) {
          players.add(pid);
          const firstDate = firstDateByPlayer.get(pid);
          const firstDt = firstDate ? new Date(firstDate + "T12:00:00") : null;
          if (firstDt && firstDt >= w.start && firstDt <= w.end) newPlayers++;
          else returningPlayers++;
        }
      }
      return {
        week_start: toLocalDateStr(w.start),
        players: players.size,
        new_players: newPlayers,
        returning_players: returningPlayers,
        churned_players: -churnedCountByWeekIndex[wIdx],
      };
    });

    let totalAttendance = 0;
    const playersByTournament = new Map<string, number>();
    const pointsByPlayerInRange = new Map<string, number>();
    for (const r of resultsInGame) {
      const t = tournamentMap.get(r.tournament_id);
      if (!t) continue;
      const dt = new Date(t.tournament_date + "T12:00:00");
      if (dt >= rangeStart && dt <= rangeEnd) {
        totalAttendance++;
        playersByTournament.set(
          r.tournament_id,
          (playersByTournament.get(r.tournament_id) ?? 0) + 1,
        );
        pointsByPlayerInRange.set(
          r.player_id,
          (pointsByPlayerInRange.get(r.player_id) ?? 0) + (r.points_earned ?? 0),
        );
      }
    }
    // Promedio de jugadores por torneo: asistencia total entre torneos con al
    // menos un resultado en el rango — un torneo sin resultados aún no cuenta.
    const avgPlayersPerTournament =
      playersByTournament.size > 0 ? totalAttendance / playersByTournament.size : 0;

    // Asistencia por torneo (una barra por evento) y promedio móvil de los últimos 4 torneos
    // incluido ese: las semanas sin torneo no aparecen como caídas.
    const events = Array.from(playersByTournament, ([id, players]) => {
      const t = tournamentMap.get(id)!;
      return {
        tournament_id: id,
        date: t.tournament_date,
        game_name: gameNameMap.get(t.game_id) ?? "—",
        players,
        avg4: 0,
      };
    }).sort(
      (a, b) => a.date.localeCompare(b.date) || a.tournament_id.localeCompare(b.tournament_id),
    );
    events.forEach((e, i) => {
      const window = events.slice(Math.max(0, i - 3), i + 1);
      e.avg4 =
        Math.round((window.reduce((sum, w) => sum + w.players, 0) / window.length) * 10) / 10;
    });

    // Mejor lugar de cada jugador en el rango, con el tamaño de ese torneo ("2.º de 24"):
    // un lugar sin el tamaño del torneo no dice nada. Empate de lugar: gana el torneo más grande.
    const bestByPlayer = new Map<string, { rank: number; field: number }>();
    for (const r of resultsInGame) {
      const field = playersByTournament.get(r.tournament_id); // solo torneos del rango
      if (!field || !r.rank) continue;
      const b = bestByPlayer.get(r.player_id);
      if (!b || r.rank < b.rank || (r.rank === b.rank && field > b.field)) {
        bestByPlayer.set(r.player_id, { rank: r.rank, field });
      }
    }

    // ---------- 4. Estado de cada jugador (a fecha de hoy, no depende del rango) ----------
    const classification = Array.from(playerDatesAll.entries())
      .map(([pid, dates]) => {
        const { status, missed } = playerStatus(dates, storeDates, todayStr);
        const lastVisit = dates[dates.length - 1];
        return {
          player_id: pid,
          geek_tag: geekTagMap.get(pid) ?? "—",
          tournaments_in_range: dates.filter((d) => {
            const dt = new Date(d + "T12:00:00");
            return dt >= rangeStart && dt <= rangeEnd;
          }).length,
          points: Math.round(pointsByPlayerInRange.get(pid) ?? 0),
          status,
          missed_tournaments: missed,
          best_rank: bestByPlayer.get(pid)?.rank ?? null,
          best_field: bestByPlayer.get(pid)?.field ?? null,
          reactivated: cameBack(dates, storeDates),
          last_visit: lastVisit,
          days_since: Math.floor(
            (today.getTime() - new Date(lastVisit + "T12:00:00").getTime()) / 86_400_000,
          ),
        };
      })
      .sort((a, b) => b.last_visit.localeCompare(a.last_visit));

    // ---------- 5. Resumen por estado ----------
    const categorySummary = Object.fromEntries(PLAYER_STATUSES.map((s) => [s, 0])) as Record<
      PlayerStatus,
      number
    >;
    for (const c of classification) categorySummary[c.status]++;

    return {
      store_id: storeId,
      league_id: data.league_id ?? null,
      available_leagues: activeLeagues ?? [],
      // toLocalDateStr y no toISOString: 23:59 local en UTC ya es el día siguiente.
      range: {
        start: toLocalDateStr(rangeStart),
        end: toLocalDateStr(rangeEnd),
      },
      pending_review: pendingReview,
      total_players: playersInRange.size,
      total_attendance: totalAttendance,
      avg_players_per_tournament: Math.round(avgPlayersPerTournament * 10) / 10,
      events,
      return_cohorts: returnCohorts(
        Array.from(playerDatesAll.values()),
        storeDates,
        toLocalDateStr(rangeStart),
        toLocalDateStr(rangeEnd),
      ),
      game_breakdown: gameBreakdown,
      attendance_trend: attendanceTrend,
      category_summary: categorySummary,
      classification,
    };
  });

// Vista de staff: solo lo jugado en la tienda del organizer, aunque el perfil sea
// privado. Nunca devuelve datos personales. El mismo error para quien no existe y
// para quien no jugó aquí, así no sirve para averiguar quién está registrado.
export const getOrganizerPlayerDetail = createServerFn({ method: "POST" })
  .middleware([requireNexusOrganizer])
  .inputValidator((d: { player_id: string; league_id?: string | null }) =>
    z
      .object({ player_id: z.string().uuid(), league_id: z.string().uuid().nullable().optional() })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { admin, player } = context;
    const storeId = player.home_store_id;
    if (!storeId) throw new Error("Tu cuenta no tiene una tienda asignada");

    // Mismo alcance que la lista de Jugadores: Circuito Nacional o una liga (sus vínculos).
    let scopeLabel = "Circuito Nacional";
    let leagueIds: string[] | null = null;
    if (data.league_id) {
      const { data: league, error: le } = await admin
        .from("store_leagues")
        .select("name")
        .eq("id", data.league_id)
        .eq("store_id", storeId)
        .maybeSingle();
      if (le) failDb(le);
      if (!league) throw new Error("Esta liga no es de tu tienda");
      scopeLabel = league.name;
      const { data: links, error: lke } = await admin
        .from("store_league_tournaments")
        .select("tournament_id")
        .eq("league_id", data.league_id);
      if (lke) failDb(lke);
      leagueIds = (links ?? []).map((l) => l.tournament_id);
    }

    let q = admin
      .from("tournament_results")
      .select(
        "rank, points_earned, tournaments!inner(id, tournament_date, store_id, status, rejection_reason, league_id, games(name))",
      )
      .eq("player_id", data.player_id)
      .eq("tournaments.store_id", storeId);
    q = leagueIds
      ? q.in("tournament_id", leagueIds).in("tournaments.status", [...LEAGUE_COUNTED_STATUSES])
      : q.is("tournaments.league_id", null).in("tournaments.status", ["APPROVED", "PUBLISHED"]);
    const { data: rawRows, error } = await q;
    if (error) failDb(error);
    const rows = (rawRows ?? []).filter((r) => !leagueIds || countsForLeague(r.tournaments));
    if (!rows.length) throw new Error(`Este jugador no tiene torneos en ${scopeLabel}`);

    const { data: target, error: targetError } = await admin
      .from("players")
      .select("geek_tag")
      .eq("id", data.player_id)
      .single();
    if (targetError) failDb(targetError);

    // Tamaño de cada torneo: un lugar solo se entiende junto al número de jugadores.
    const ids = rows.map((r) => r.tournaments.id);
    const entries = await selectAllPages<{ tournament_id: string }>((from, to) =>
      admin
        .from("tournament_results")
        .select("tournament_id")
        .in("tournament_id", ids)
        .order("id")
        .range(from, to),
    );
    const fieldSize = new Map<string, number>();
    for (const e of entries ?? []) {
      fieldSize.set(e.tournament_id, (fieldSize.get(e.tournament_id) ?? 0) + 1);
    }

    const tournaments = rows
      .map((r) => ({
        id: r.tournaments.id,
        date: r.tournaments.tournament_date,
        game: r.tournaments.games?.name ?? "—",
        rank: r.rank,
        field_size: fieldSize.get(r.tournaments.id) ?? 0,
        points: Math.round(r.points_earned ?? 0),
      }))
      .sort((a, b) => b.date.localeCompare(a.date));

    return {
      geek_tag: target.geek_tag,
      scope_label: scopeLabel,
      total_points: tournaments.reduce((sum, t) => sum + t.points, 0),
      last_visit: tournaments[0].date,
      tournaments,
    };
  });

// ---------- Historial de Torneos (organizer scoped) ----------

// ---------- Circuito y ligas lado a lado ----------
// Un torneo puede contar para el circuito y para una o más ligas: cada fila es un alcance
// independiente y las filas NO se suman. Mismas reglas que getStoreAnalytics: circuito =
// league_id null y aprobado/publicado; liga = vinculado en store_league_tournaments y
// countsForLeague. Sin invitados aún separados (ver plan de estadísticas).
export const getScopeSummary = createServerFn({ method: "POST" })
  .middleware([requireNexusOrganizer])
  .inputValidator((d: { date_from: string; date_to: string; game_id?: string | null }) =>
    z
      .object({
        date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        game_id: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { admin, player } = context;
    const storeId = player.home_store_id;
    if (!storeId) throw new Error("Tu cuenta no tiene una tienda asignada");

    const { data: leagues, error: le } = await admin
      .from("store_leagues")
      .select("id, name")
      .eq("store_id", storeId)
      .eq("status", "active")
      .order("name");
    if (le) failDb(le);

    let tq = admin
      .from("tournaments")
      .select("id, tournament_date, status, rejection_reason, league_id")
      .eq("store_id", storeId)
      .in("status", [...LEAGUE_COUNTED_STATUSES]);
    if (data.game_id) tq = tq.eq("game_id", data.game_id);
    const { data: tournaments, error: te } = await tq;
    if (te) failDb(te);
    const byId = new Map((tournaments ?? []).map((t) => [t.id, t]));

    const leagueIds = (leagues ?? []).map((l) => l.id);
    const { data: links, error: lke } = leagueIds.length
      ? await admin
          .from("store_league_tournaments")
          .select("league_id, tournament_id")
          .in("league_id", leagueIds)
      : { data: [], error: null };
    if (lke) failDb(lke);

    const results = byId.size
      ? (
          await selectAllPages<{ player_id: string; tournament_id: string }>((from, to) =>
            admin
              .from("tournament_results")
              .select("player_id, tournament_id, tournaments!inner(store_id)")
              .eq("tournaments.store_id", storeId)
              .order("id")
              .range(from, to),
          )
        ).filter((r) => byId.has(r.tournament_id))
      : [];

    const circuitIds = new Set(
      (tournaments ?? [])
        .filter(
          (t) => t.league_id === null && (t.status === "APPROVED" || t.status === "PUBLISHED"),
        )
        .map((t) => t.id),
    );

    const summarize = (scopeIds: Set<string>) => {
      const inRange = (id: string) => {
        const d = byId.get(id)?.tournament_date ?? "";
        return d >= data.date_from && d <= data.date_to;
      };
      const firstVisit = new Map<string, string>();
      const perEvent = new Map<string, number>();
      const players = new Set<string>();
      for (const r of results ?? []) {
        if (!scopeIds.has(r.tournament_id)) continue;
        const date = byId.get(r.tournament_id)!.tournament_date;
        const prev = firstVisit.get(r.player_id);
        if (!prev || date < prev) firstVisit.set(r.player_id, date);
        if (!inRange(r.tournament_id)) continue;
        perEvent.set(r.tournament_id, (perEvent.get(r.tournament_id) ?? 0) + 1);
        players.add(r.player_id);
      }
      const sizes = [...perEvent.values()].sort((a, b) => a - b);
      const mid = Math.floor(sizes.length / 2);
      const median = !sizes.length
        ? 0
        : sizes.length % 2
          ? sizes[mid]
          : Math.round(((sizes[mid - 1] + sizes[mid]) / 2) * 10) / 10;
      const newPlayers = [...players].filter((p) => {
        const f = firstVisit.get(p)!;
        return f >= data.date_from && f <= data.date_to;
      }).length;
      const eventIds = [...perEvent.keys()];
      return {
        events: eventIds.length,
        median_players: median,
        unique_players: players.size,
        new_players: newPlayers,
        also_circuit: eventIds.filter((id) => circuitIds.has(id)).length,
      };
    };

    return {
      scopes: [
        { id: null, name: "Circuito Nacional", ...summarize(circuitIds) },
        ...(leagues ?? []).map((l) => {
          const scopeIds = new Set(
            (links ?? [])
              .filter((k) => k.league_id === l.id)
              .map((k) => k.tournament_id)
              .filter((id) => {
                const t = byId.get(id);
                return !!t && countsForLeague(t);
              }),
          );
          return { id: l.id, name: l.name, ...summarize(scopeIds) };
        }),
      ],
    };
  });
