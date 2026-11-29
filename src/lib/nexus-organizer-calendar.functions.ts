import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireNexusOrganizer } from "./nexus-auth.middleware";
import { getNexusAdmin, failDb } from "./nexus-admin.server";
import { mexicoDateStr, todayInMexicoStr, mondayOfWeek, toLocalDateStr } from "./utils";
import { loadCancellations, occurrenceKey } from "./nexus-schedule-events.server";
import type { TablesInsert } from "./database.types";
import type { TournamentStatus } from "./nexus-admin-shared";

// Semana del calendario de una tienda (lunes a domingo): cada horario con su estado de reporte.
async function buildOrganizerWeek(admin: any, storeId: string | null, weekStart?: string) {
  const today = new Date();
  let monday: Date;
  if (weekStart) {
    monday = new Date(weekStart + "T00:00:00");
  } else {
    monday = mondayOfWeek(today);
  }
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);
  const mondayStr = toLocalDateStr(monday);
  const sundayStr = toLocalDateStr(sunday);

  const emptyStats = {
    total_overdue: 0,
    uploaded_so_far: 0,
    days_elapsed: 0,
    total_expected: 0,
    today_expected: 0,
    today_submitted: 0,
  };

  if (!storeId) {
    return { week_start: mondayStr, week_end: sundayStr, entries: [], stats: emptyStats };
  }

  const { data: schedules, error: se } = await admin
    .from("store_schedules")
    .select(
      "id, store_id, game_id, day_of_week, start_time, created_at, stores(id, name, city, state, zone, phone, instagram)",
    )
    .eq("store_id", storeId);
  if (se) failDb(se);

  // Épica 4: horarios propios de ligas internas que NO comparten slot con el
  // circuito nacional se agregan como entradas de calendario aparte; los que
  // sí comparten (shares_national_slot) solo etiquetan la entrada nacional.
  const { data: leagueSchedules, error: lse } = await admin
    .from("store_league_schedules")
    .select(
      "id, store_id, league_id, game_id, day_of_week, start_time, shares_national_slot, national_schedule_id, created_at, store_leagues(name, status)",
    )
    .eq("store_id", storeId);
  if (lse) failDb(lse);

  const activeLeagueSchedules = (leagueSchedules ?? []).filter(
    (s: any) =>
      (Array.isArray(s.store_leagues) ? s.store_leagues[0] : s.store_leagues)?.status === "active",
  );
  const sharedLeagueNameByNationalId = new Map<string, string>();
  activeLeagueSchedules
    .filter((s: any) => s.shares_national_slot && s.national_schedule_id)
    .forEach((s: any) => {
      const name =
        (Array.isArray(s.store_leagues) ? s.store_leagues[0] : s.store_leagues)?.name ?? null;
      if (name) sharedLeagueNameByNationalId.set(s.national_schedule_id, name);
    });
  const ownLeagueSchedules = activeLeagueSchedules.filter((s: any) => !s.shares_national_slot);

  // Excepciones puntuales (una fecha) a los horarios de liga de esta semana —
  // Épica 4: solo aplican a ligas internas, no al circuito nacional.
  const ownScheduleIds = ownLeagueSchedules.map((s: any) => s.id);
  const { data: overrides } = ownScheduleIds.length
    ? await admin
        .from("store_league_schedule_overrides")
        .select("league_schedule_id, occurrence_date, start_time, label")
        .in("league_schedule_id", ownScheduleIds)
        .gte("occurrence_date", mondayStr)
        .lte("occurrence_date", sundayStr)
    : { data: [] as any[] };
  const overrideByScheduleId = new Map<string, { start_time: string | null; label: string | null }>(
    (overrides ?? []).map((o: any) => [
      o.league_schedule_id,
      { start_time: o.start_time, label: o.label },
    ]),
  );

  const gameIds = Array.from(
    new Set([
      ...(schedules ?? []).map((s: any) => s.game_id),
      ...ownLeagueSchedules.map((s: any) => s.game_id),
    ]),
  );
  const { data: gamesData } = gameIds.length
    ? await admin.from("games").select("id, name").in("id", gameIds)
    : { data: [] as any[] };
  const gameNamesMap = new Map((gamesData ?? []).map((g: any) => [g.id, g.name]));

  const { data: weekTournaments } = await admin
    .from("tournaments")
    .select("id, store_id, game_id, tournament_date, status, rejection_reason, league_id")
    .eq("store_id", storeId)
    .gte("tournament_date", mondayStr)
    .lte("tournament_date", sundayStr);

  const tournamentMap = new Map<string, any>();
  (weekTournaments ?? []).forEach((t: any) => {
    const d = new Date(t.tournament_date + "T12:00:00");
    tournamentMap.set(`${t.store_id}-${t.game_id}-${d.getDay()}-${t.league_id ?? "national"}`, t);
  });

  const cancellations = await loadCancellations(admin, [storeId], mondayStr, sundayStr);
  const nowMs = Date.now();
  const buildEntry = (
    s: {
      id?: string;
      store_id: string;
      game_id: string;
      day_of_week: number;
      start_time: string;
      stores?: any;
    },
    leagueId: string | null,
    leagueName: string | null,
  ) => {
    const store = s.stores;
    const tournament = tournamentMap.get(
      `${s.store_id}-${s.game_id}-${s.day_of_week}-${leagueId ?? "national"}`,
    );
    const offset = s.day_of_week === 0 ? 6 : s.day_of_week - 1;
    const entryDate = new Date(monday);
    entryDate.setDate(monday.getDate() + offset);
    const entryDateStr = toLocalDateStr(entryDate);
    const override = leagueId && s.id ? overrideByScheduleId.get(s.id) : undefined;
    const effectiveStartTime = override?.start_time || s.start_time;
    const [h, m] = String(effectiveStartTime).split(":").map(Number);
    const tStart = new Date(entryDate);
    tStart.setHours(h, m, 0, 0);
    const tEnd = new Date(tStart);
    tEnd.setHours(h + 3, m, 0, 0);
    const isToday = entryDate.toDateString() === today.toDateString();
    const isPast = entryDate < today && !isToday;
    const isFuture = entryDate > today && !isToday;
    const isOngoing = isToday && nowMs >= tStart.getTime() && nowMs <= tEnd.getTime();
    const hasEnded = isPast || (isToday && nowMs > tEnd.getTime());
    const isSubmitted =
      tournament &&
      (tournament.status !== "DRAFT" ||
        (tournament.status === "DRAFT" && !tournament.rejection_reason));
    let reportStatus: "submitted" | "overdue" | "pending" | "upcoming" | "cancelled";
    const cancellationReason =
      cancellations.get(occurrenceKey(s.store_id, s.game_id, leagueId, entryDateStr)) ?? null;
    if (isSubmitted) reportStatus = "submitted";
    else if (cancellationReason && !tournament) reportStatus = "cancelled";
    else if (hasEnded && !tournament) reportStatus = "overdue";
    else if (isFuture) reportStatus = "upcoming";
    else reportStatus = "pending";
    return {
      id: `${s.store_id}-${s.game_id}-${s.day_of_week}-${leagueId ?? "national"}`,
      store_id: s.store_id,
      game_id: s.game_id,
      game_name: gameNamesMap.get(s.game_id) ?? "—",
      store_name: store?.name ?? "—",
      city: store?.city ?? "—",
      zone: store?.zone ?? "Zona Extendida",
      phone: store?.phone ?? null,
      instagram: store?.instagram ?? null,
      day_of_week: s.day_of_week,
      date: entryDateStr,
      start_time: String(effectiveStartTime).slice(0, 5),
      is_past: isPast,
      is_today: isToday,
      is_future: isFuture,
      is_ongoing: isOngoing,
      has_ended: hasEnded,
      report_status: reportStatus,
      cancellation_reason: cancellationReason,
      tournament_id: tournament?.id ?? null,
      tournament_status: tournament?.status ?? null,
      league_id: leagueId,
      league_name: leagueName,
      league_schedule_id: leagueId ? (s.id ?? null) : null,
      override_label: override?.label ?? null,
      is_override: Boolean(override),
    };
  };

  // Un horario creado después de esa fecha no existía entonces: no genera "Sin resultados"
  // falsos al mirar semanas pasadas. (Un horario borrado ya no aparece; eso no se puede saber.)
  const existedOn = (s: any, e: { date: string }) =>
    !s.created_at || mexicoDateStr(new Date(s.created_at)) <= e.date;
  const entries = [
    ...(schedules ?? []).map(
      (s: any) => [s, buildEntry(s, null, sharedLeagueNameByNationalId.get(s.id) ?? null)] as const,
    ),
    ...ownLeagueSchedules.map(
      (s: any) =>
        [
          s,
          buildEntry(
            s,
            s.league_id,
            (Array.isArray(s.store_leagues) ? s.store_leagues[0] : s.store_leagues)?.name ?? null,
          ),
        ] as const,
    ),
  ]
    .filter(([s, e]) => existedOn(s, e))
    .map(([, e]) => e);

  const elapsedEntries = entries.filter(
    (e: any) => !e.is_future && e.report_status !== "cancelled",
  );
  const uploadedSoFar = elapsedEntries.filter((e: any) => e.report_status === "submitted").length;
  const totalOverdue = entries.filter((e: any) => e.report_status === "overdue").length;
  return {
    week_start: mondayStr,
    week_end: sundayStr,
    entries,
    stats: {
      total_overdue: totalOverdue,
      uploaded_so_far: uploadedSoFar,
      days_elapsed: elapsedEntries.length,
      total_expected: entries.length,
      today_expected: entries.filter((e: any) => e.is_today).length,
      today_submitted: entries.filter((e: any) => e.is_today && e.report_status === "submitted")
        .length,
    },
  };
}

export const getOrganizerCalendar = createServerFn({ method: "POST" })
  .middleware([requireNexusOrganizer])
  .inputValidator((d: { week_start?: string }) =>
    z.object({ week_start: z.string().optional() }).parse(d),
  )
  .handler(async ({ data, context }) =>
    buildOrganizerWeek(context.admin, context.player.home_store_id, data.week_start),
  );

// Torneos ya jugados sin resultados en las últimas `weeks` semanas (la actual incluida),
// del más reciente al más antiguo. Para "Necesita atención" en Inicio.
export const getOrganizerOverdue = createServerFn({ method: "POST" })
  .middleware([requireNexusOrganizer])
  .inputValidator((d: { weeks?: number }) =>
    z.object({ weeks: z.number().int().min(1).max(26).default(8) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    // Lunes de la semana en México (el server corre en UTC: el domingo en la noche ya es lunes).
    const monday = mondayOfWeek(new Date(`${todayInMexicoStr()}T12:00:00`));
    const weeks = await Promise.all(
      Array.from({ length: data.weeks }, (_, i) => {
        const d = new Date(monday);
        d.setDate(monday.getDate() - 7 * i);
        return buildOrganizerWeek(context.admin, context.player.home_store_id, toLocalDateStr(d));
      }),
    );
    const overdue = weeks
      .flatMap((w) => w.entries)
      .filter((e: any) => e.report_status === "overdue")
      .sort((a: any, b: any) => b.date.localeCompare(a.date));
    return { weeks: data.weeks, overdue };
  });

// ---------- Store Analytics ----------
