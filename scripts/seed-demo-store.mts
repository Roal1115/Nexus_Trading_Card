// Datos demo de Dojo Nakama para grabar los videos de venta. SOLO sandbox.
// Run: npx tsx scripts/seed-demo-store.mts
// Se puede correr otra vez: borra lo que creó antes (ids fijos) y lo vuelve a crear igual.
// Deja además el archivo Bandai del miércoles 25 nov (que queda "Sin resultados") para subirlo en video.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

process.loadEnvFile(".env.test");
if (!process.env.NEXUS_URL?.includes("ssbifqcvuhcfijbdtjjh")) {
  throw new Error("NEXUS_URL de .env.test no es el sandbox. No se tocó nada.");
}
const { getNexusAdmin } = await import("../src/lib/nexus-admin.server");
const { recomputeSnapshot } = await import("../src/lib/nexus-admin-core");
const admin = getNexusAdmin();

const STORE = "5b83f709-679c-4fbe-943a-e63c71d075ef"; // Dojo Nakama
const GAME = "fc7a051d-fdab-4614-b908-9df122b5b581"; // One Piece
const ORGANIZER = "173c2f6f-fe7f-4e77-bf25-2fdea6f5ba2a"; // OrganizadorDemo
const LEAGUE = "5e5d7119-ac24-4a58-b8fb-4d9002d8ed90"; // Liga Dojo Nakama (lunes)
const SEASON = "444a3fc0-5222-466a-8e39-8b6599d3093d"; // la de los torneos de sep-oct

// Asistencia que crece; 25 nov queda sin subir (atrasado) y 13 nov ya está cancelado.
type Ev = {
  date: string;
  size: number;
  kind: "published" | "league" | "rejected" | "review" | "file";
};
const EVENTS: Ev[] = [
  { date: "2026-10-16", size: 16, kind: "published" },
  { date: "2026-10-19", size: 12, kind: "league" },
  { date: "2026-10-21", size: 18, kind: "published" },
  { date: "2026-10-23", size: 17, kind: "published" },
  { date: "2026-10-26", size: 13, kind: "league" },
  { date: "2026-10-28", size: 19, kind: "published" },
  { date: "2026-10-30", size: 21, kind: "published" },
  { date: "2026-11-02", size: 14, kind: "league" },
  { date: "2026-11-04", size: 22, kind: "published" },
  { date: "2026-11-06", size: 23, kind: "published" },
  { date: "2026-11-09", size: 15, kind: "league" },
  { date: "2026-11-11", size: 24, kind: "published" },
  { date: "2026-11-18", size: 25, kind: "rejected" },
  { date: "2026-11-20", size: 27, kind: "published" },
  { date: "2026-11-23", size: 17, kind: "league" },
  { date: "2026-11-25", size: 28, kind: "file" },
  { date: "2026-11-27", size: 30, kind: "review" },
];
const LINKED_TO_LEAGUE = new Set(["2026-11-04", "2026-11-20"]); // circuito que también cuenta para la liga
const REJECTION =
  "Al archivo le faltan los Membership Number de 3 jugadores. Vuelve a exportarlo desde Bandai TCG+";

// Azar con semilla: mismo resultado en cada corrida.
let seed = 20261128;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const shuffle = <T,>(a: T[]) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const fixedId = (key: string) => {
  const h = createHash("sha256").update(`demo-seed:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const ok = <T,>({ data, error }: { data: T; error: { message: string } | null }) => {
  if (error) throw new Error(error.message);
  return data;
};

// 1) Borrar la corrida anterior.
const ids = EVENTS.map((e) => fixedId(`t:${e.date}`));
const urls = ids.map((id) => `/organizer/tournaments/${id}`);
// El 25 nov se sube en el video 1: su id no es fijo, así que se busca por fecha.
const filmed = ok(
  await admin
    .from("tournaments")
    .select("id")
    .eq("store_id", STORE)
    .eq("tournament_date", "2026-11-25"),
).map((t) => t.id);
ids.push(...filmed);
urls.push(...filmed.map((id) => `/organizer/tournaments/${id}`));
ok(await admin.from("notifications").delete().in("url", urls));
ok(await admin.from("tournament_round_results").delete().in("tournament_id", ids));
ok(await admin.from("tournaments").delete().in("id", ids)); // results y ligas en cascada
ok(await admin.from("schedule_cancellations").delete().eq("id", fixedId("cancel:2026-11-16")));
ok(await admin.from("store_league_schedules").delete().eq("id", fixedId("league-schedule")));
ok(await admin.from("store_league_prizes").delete().eq("league_id", LEAGUE));
ok(
  await admin
    .from("stores")
    .update({
      description:
        "Torneos de One Piece lunes, miércoles y viernes. Mesas para 40 jugadores, sobres y singles.",
      opening_hours: "Lun-Dom 13:00-22:00", // abre los lunes: ese día es la liga
    })
    .eq("id", STORE),
);

// 2) Jugadores: los que ya juegan aquí y otros del sandbox para los primerizos. Todos ficticios.
type P = { id: string; tag: string; bandai: string; skill: number; leader: string };
type IdRow = {
  player_id: string;
  tcg_user_id: string;
  players: { geek_tag: string; display_name: string | null };
};
const withIds = ok(
  await admin
    .from("player_tcg_ids")
    .select("player_id, tcg_user_id, players!inner(geek_tag, display_name, role)")
    .eq("game_id", GAME)
    .eq("players.role", "player")
    .order("player_id"),
) as unknown as IdRow[];
const storeTournaments = ok(await admin.from("tournaments").select("id").eq("store_id", STORE)).map(
  (t) => t.id,
);
const regulars = new Set(
  ok(
    await admin
      .from("tournament_results")
      .select("player_id")
      .in("tournament_id", storeTournaments),
  ).map((r) => r.player_id),
);
const leaders = ok(
  await admin
    .from("deck_identifiers")
    .select("id")
    .eq("game_id", GAME)
    .eq("is_active", true)
    .order("id"),
).map((d) => d.id);
const usable = withIds.filter(
  (r) => r.players.geek_tag !== "Prueba Uno" && (r.players.display_name ?? "").length <= 24,
);
const toP = (r: IdRow): P => ({
  id: r.player_id,
  tag: r.players.geek_tag,
  bandai: r.tcg_user_id,
  skill: rand(),
  leader: leaders[Math.floor(rand() * leaders.length)],
});
const known = shuffle(usable.filter((r) => regulars.has(r.player_id)).map(toP));
const fresh = shuffle(usable.filter((r) => !regulars.has(r.player_id)).map(toP));

// Grupos: cada uno produce un estado que el video muestra.
const core = known.splice(0, 8).map((p) => ({ ...p, skill: p.skill * 0.5 + 0.5 })); // frecuentes
const casual = known.splice(0, 12); // ocasionales
const lapsing = known.splice(0, 5); // venían y dejaron de venir → por recuperar
const comeback = known.splice(0, 2); // faltaron mucho y volvieron el 20 nov → reactivado
const oldTimers = known; // de sep-oct, vienen de vez en cuando
const newcomers: P[] = []; // primerizos de estas semanas; algunos vuelven

const attendance = new Map<string, P[]>();
const lastSeen = new Map<string, string>();
for (const ev of EVENTS) {
  const league = ev.kind === "league";
  const going = new Map<string, P>();
  const add = (p: P) => going.set(p.id, p);
  core.forEach((p) => rand() < (league ? 0.75 : 0.9) && add(p));
  casual.forEach((p) => rand() < (league ? 0.3 : 0.5) && add(p));
  if (ev.date <= "2026-11-04") lapsing.forEach((p) => rand() < 0.8 && add(p));
  if (ev.date <= "2026-10-21" || ev.date === "2026-11-20") comeback.forEach(add);
  newcomers.forEach((p) => rand() < 0.45 && add(p));
  // Siempre llegan 1 a 3 nuevos; el resto se llena con veteranos.
  const nNew = Math.min(fresh.length, league ? 1 : 1 + Math.floor(rand() * 3));
  for (const p of fresh.splice(0, nNew)) {
    add(p);
    newcomers.push(p);
  }
  // Veteranos por turno (el que lleva más sin venir primero), para que no se pierdan todos.
  for (const p of oldTimers.sort((a, b) =>
    (lastSeen.get(a.id) ?? "").localeCompare(lastSeen.get(b.id) ?? ""),
  )) {
    if (going.size >= ev.size) break;
    add(p);
  }
  // Tope al tamaño del evento para que la curva crezca parejo; los grupos que marcan un estado se quedan.
  const pinned = new Set(
    [...core, ...lapsing, ...comeback, ...newcomers.slice(-nNew)].map((p) => p.id),
  );
  for (const p of shuffle([...going.values()])) {
    if (going.size <= ev.size) break;
    if (!pinned.has(p.id)) going.delete(p.id);
  }
  attendance.set(ev.date, [...going.values()]);
  for (const id of going.keys()) lastSeen.set(id, ev.date);
}

// 3) Suizo simple: emparejar por récord, ganar según nivel. Da posiciones, puntos, OMW y rondas.
function swiss(players: P[]) {
  const rounds = players.length <= 8 ? 3 : players.length <= 16 ? 4 : 5;
  const wins = new Map(players.map((p) => [p.id, 0]));
  const opps = new Map(players.map((p) => [p.id, [] as string[]]));
  const hadBye = new Set<string>();
  const games: Array<{ round: number; a: P; b: P | null; aWon: boolean; aDie: boolean }> = [];
  for (let round = 1; round <= rounds; round++) {
    const order = shuffle([...players]).sort((x, y) => wins.get(y.id)! - wins.get(x.id)!);
    if (order.length % 2) {
      const i = order.map((p) => hadBye.has(p.id)).lastIndexOf(false);
      const [bye] = order.splice(i === -1 ? order.length - 1 : i, 1);
      hadBye.add(bye.id);
      wins.set(bye.id, wins.get(bye.id)! + 1);
      games.push({ round, a: bye, b: null, aWon: true, aDie: true });
    }
    while (order.length) {
      const a = order.shift()!;
      let j = order.findIndex((b) => !opps.get(a.id)!.includes(b.id));
      if (j === -1) j = 0;
      const [b] = order.splice(j, 1);
      const aWon = rand() < 1 / (1 + Math.exp(-(a.skill - b.skill) * 4));
      const w = aWon ? a : b;
      wins.set(w.id, wins.get(w.id)! + 1);
      opps.get(a.id)!.push(b.id);
      opps.get(b.id)!.push(a.id);
      games.push({ round, a, b, aWon, aDie: rand() < 0.5 });
    }
  }
  const winPct = (id: string) => Math.max(wins.get(id)! / rounds, 1 / 3);
  const table = players
    .map((p) => {
      const o = opps.get(p.id)!;
      const omw = o.length ? (o.reduce((s, id) => s + winPct(id), 0) / o.length) * 100 : 0;
      const w = wins.get(p.id)!;
      return { p, wins: w, losses: rounds - w, omw: Math.round(omw * 100) / 100 };
    })
    .sort((x, y) => y.wins - x.wins || y.omw - x.omw);
  const top = table[0].wins * 3;
  return {
    games,
    table: table.map((r, i) => ({
      ...r,
      rank: i + 1,
      match_points: r.wins * 3,
      points_earned: top > 0 ? Math.round(((r.wins * 3) / top) * 10000) / 100 : 0,
    })),
  };
}

// 4) Escribir.
ok(
  await admin.from("store_league_schedules").insert({
    id: fixedId("league-schedule"),
    league_id: LEAGUE,
    store_id: STORE,
    game_id: GAME,
    day_of_week: 1,
    start_time: "19:00",
    shares_national_slot: false,
    created_at: "2026-10-19T00:00:00-06:00", // desde que arrancó la liga; el calendario no muestra fechas anteriores al horario
  }),
);
ok(
  await admin.from("schedule_cancellations").insert({
    id: fixedId("cancel:2026-11-16"),
    store_id: STORE,
    game_id: GAME,
    league_id: LEAGUE,
    occurrence_date: "2026-11-16",
    reason: "Día de la Revolución: la tienda cierra",
    cancelled_by: ORGANIZER,
  }),
);

ok(
  await admin.from("store_league_prizes").insert(
    [
      "1.er lugar: caja de booster",
      "2.º lugar: 12 sobres",
      "3.º y 4.º: 6 sobres",
      "6 fechas jugadas: promo",
    ].map((description, i) => ({
      id: fixedId(`prize:${i}`),
      league_id: LEAGUE,
      description,
      sort_order: i,
    })),
  ),
);

const times: Record<number, string> = { 1: "19:00", 3: "20:30", 5: "19:00" };
const csvRows: string[] = [];
for (const ev of EVENTS) {
  const { games, table } = swiss(attendance.get(ev.date)!);
  if (ev.kind === "file") {
    csvRows.push("Ranking,User Name,Membership Number,Win Points,OMW %");
    for (const r of table)
      csvRows.push([r.rank, r.p.tag, r.p.bandai, r.match_points, r.omw].join(","));
    continue;
  }
  const id = fixedId(`t:${ev.date}`);
  const [y, m] = ev.date.split("-").map(Number);
  const uploadedAt = `${ev.date}T23:59:00-06:00`; // la noche del torneo, hora de México
  const live = ev.kind === "published" || ev.kind === "league";
  ok(
    await admin.from("tournaments").insert({
      id,
      store_id: STORE,
      game_id: GAME,
      tournament_date: ev.date,
      tournament_time: times[new Date(`${ev.date}T12:00:00Z`).getUTCDay()],
      qualifying_month: m,
      qualifying_semester: m <= 6 ? 1 : 2,
      qualifying_year: y,
      season_id: ev.kind === "league" ? null : SEASON,
      status: live ? "PUBLISHED" : "DRAFT",
      league_id: ev.kind === "league" ? LEAGUE : null,
      rejection_reason: ev.kind === "rejected" ? REJECTION : null,
      uploaded_by: ORGANIZER,
      created_at: uploadedAt,
      ...(live
        ? { approved_at: uploadedAt, approved_by: ORGANIZER, published_at: uploadedAt }
        : {}),
    }),
  );
  ok(
    await admin.from("tournament_results").insert(
      table.map((r) => ({
        tournament_id: id,
        player_id: r.p.id,
        rank: r.rank,
        wins: r.wins,
        losses: r.losses,
        draws: 0,
        match_points: r.match_points,
        omw_percentage: r.omw,
        points_earned: r.points_earned,
      })),
    ),
  );
  // Igual que al subir: uno de solo liga también queda vinculado a su liga.
  if (ev.kind === "league" || LINKED_TO_LEAGUE.has(ev.date)) {
    ok(
      await admin.from("store_league_tournaments").insert({ league_id: LEAGUE, tournament_id: id }),
    );
  }
  if (!live) continue;
  const row = (round: number, me: P, them: P | null, won: boolean, die: boolean) => ({
    tournament_id: id,
    reporter_player_id: me.id,
    player_id: me.id,
    opponent_player_id: them?.id ?? null,
    round_number: round,
    is_bye: !them,
    player_leader_id: me.leader,
    opponent_leader_id: them?.leader ?? null,
    won_die_roll: them ? die : null,
    turn_order: them ? (die ? "first" : "second") : null,
    won_match: won,
    is_auto_populated: false,
    status: "confirmed",
  });
  ok(
    await admin
      .from("tournament_round_results")
      .insert(
        games.flatMap((g) =>
          g.b
            ? [row(g.round, g.a, g.b, g.aWon, g.aDie), row(g.round, g.b, g.a, !g.aWon, !g.aDie)]
            : [row(g.round, g.a, null, true, true)],
        ),
      ),
  );
}
// El trigger avisa a cada rival de cada ronda: en datos demo eso solo llena bandejas.
ok(await admin.from("notifications").delete().in("url", urls));

// 5) Rankings mensuales, como al aprobar.
for (const [month, key] of [
  [10, "2026-10"],
  [11, "2026-11"],
] as const) {
  await recomputeSnapshot(admin, GAME, STORE, "MONTHLY", key, { year: 2026, month });
}

mkdirSync("videos/demo-data", { recursive: true });
const file = "videos/demo-data/dojo-nakama-2026-11-25.csv";
writeFileSync(file, csvRows.join("\n") + "\n");

const n = (k: Ev["kind"]) => EVENTS.filter((e) => e.kind === k).length;
console.log(
  `Listo: ${n("published")} de circuito publicados, ${n("league")} de liga, 1 en revisión, 1 rechazado.`,
);
console.log(`Primerizos nuevos: ${newcomers.length}. Archivo para subir en video: ${file}`);
