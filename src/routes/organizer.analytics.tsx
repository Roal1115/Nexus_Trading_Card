import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Loader2, HelpCircle } from "lucide-react";
import {
  PLAYER_STATUS_COLORS,
  PLAYER_STATUS_HELP,
  PLAYER_STATUS_LABELS,
  PLAYER_STATUSES,
  RETURN_WINDOW,
} from "@/lib/player-status";
import {
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Legend,
  ReferenceLine,
} from "recharts";
import { Link } from "@tanstack/react-router";
import { AXIS, CHART, TOOLTIP } from "@/components/organizer/chart-theme";
import { useNexusRole } from "@/hooks/use-nexus-role";
import {
  getScopeSummary,
  getStoreAnalytics,
  getStorePageViewAnalytics,
} from "@/lib/nexus-organizer.functions";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScopeFilters } from "@/components/organizer/scope-filters";
import { SkeletonLine, SkeletonBlock } from "@/components/ui/skeleton-loader";
import { BTN_OUTLINE, FOCUS_RING, InlineError, SECTION } from "@/components/stores/store-ui";

export const Route = createFileRoute("/organizer/analytics")({
  head: () => ({ meta: [{ title: "Estadísticas — Nexus" }] }),
  component: OrganizerAnalytics,
});

type AnalyticsResult = Awaited<ReturnType<typeof getStoreAnalytics>>;

type PageViewResult = Awaited<ReturnType<typeof getStorePageViewAnalytics>>;

// "3 sep"; con año solo si no es el actual.
const fmtDay = (iso: string) => {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
};

// Fila de dato secundario: label 12px sobre cifra mono (Stat Row, sin tiles ni íconos).
function Stat({ label, value, lead }: { label: string; value: number; lead?: boolean }) {
  return (
    <div>
      <dt className="text-sm text-foreground-secondary">{label}</dt>
      <dd
        className={`mt-1 font-mono-stat font-bold ${lead ? "text-3xl text-warning @2xl:text-4xl" : "text-2xl text-foreground"}`}
      >
        {value}
      </dd>
    </div>
  );
}

function AttendanceByEvent({ events }: { events: AnalyticsResult["events"] }) {
  const last = events.at(-1);
  const manyGames = new Set(events.map((e) => e.game_name)).size > 1;
  return (
    <section className={SECTION}>
      <h2 className="text-xl font-semibold">Asistencia por torneo</h2>
      <p className="mt-1 text-sm text-foreground-secondary">
        {last
          ? `Último torneo (${fmtDay(last.date)}): ${last.players} ${last.players === 1 ? "jugador" : "jugadores"} · promedio de los últimos 4: ${last.avg4}`
          : "No hay torneos con resultados en este periodo."}
      </p>
      {events.length > 0 && (
        <div className="mt-4">
          <ResponsiveContainer width="100%" height={260}>
            <ComposedChart data={events}>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
              <XAxis dataKey="date" tickFormatter={fmtDay} {...AXIS} />
              <YAxis allowDecimals={false} {...AXIS} />
              <Tooltip
                {...TOOLTIP}
                cursor={{ fill: "rgba(255,255,255,0.04)" }}
                labelFormatter={(label, payload) => {
                  const game = payload?.[0]?.payload?.game_name;
                  return `${fmtDay(String(label))}${manyGames && game ? ` · ${game}` : ""}`;
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar
                dataKey="players"
                name="Jugadores"
                fill={CHART.primary}
                radius={[4, 4, 0, 0]}
                maxBarSize={48}
              />
              <Line
                type="monotone"
                dataKey="avg4"
                name="Promedio de 4 torneos"
                stroke={CHART.muted}
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

const monthLabel = (ym: string) =>
  new Date(`${ym}-15T12:00:00`).toLocaleDateString("es-MX", { month: "short", year: "numeric" });

// Una tabla y no una gráfica: pocas filas, y cada porcentaje necesita su número de jugadores.
function ReturnTable({ cohorts }: { cohorts: AnalyticsResult["return_cohorts"] }) {
  return (
    <section className={SECTION}>
      <h2 className="text-xl font-semibold">¿Vuelven los que vienen por primera vez?</h2>
      <p className="mt-1 text-sm text-foreground-secondary">
        Volvió = jugó en alguno de los siguientes {RETURN_WINDOW} torneos de la tienda. El
        porcentaje solo cuenta a quienes ya tuvieron esos {RETURN_WINDOW} torneos; los demás están
        en espera.
      </p>
      {cohorts.length === 0 ? (
        <p className="mt-4 text-sm text-foreground-secondary">
          No hubo jugadores nuevos en este periodo.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y border-border text-left text-foreground-secondary">
              <tr>
                <th scope="col" className="px-2 py-2 sm:px-3 font-medium">
                  Primera visita
                </th>
                <th scope="col" className="px-2 py-2 sm:px-3 text-right font-medium">
                  Nuevos
                </th>
                <th scope="col" className="px-2 py-2 sm:px-3 text-right font-medium">
                  Volvieron
                </th>
                <th scope="col" className="px-2 py-2 sm:px-3 text-right font-medium">
                  En espera
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {cohorts.map((c) => (
                <tr key={c.month}>
                  <th scope="row" className="px-2 py-2 sm:px-3 text-left font-medium capitalize">
                    {monthLabel(c.month)}
                  </th>
                  <td className="px-2 py-2 sm:px-3 text-right font-mono-stat tabular-nums">
                    {c.first_timers}
                  </td>
                  <td className="px-2 py-2 sm:px-3 text-right font-mono-stat tabular-nums">
                    {c.closed > 0 ? (
                      <>
                        <span className="font-semibold text-foreground">
                          {Math.round((c.returned / c.closed) * 100)}%
                        </span>
                        <span className="block whitespace-nowrap text-xs text-foreground-secondary">
                          {c.returned} de {c.closed}
                        </span>
                      </>
                    ) : (
                      <span className="text-foreground-secondary">—</span>
                    )}
                  </td>
                  <td className="px-2 py-2 sm:px-3 text-right font-mono-stat tabular-nums text-foreground-secondary">
                    {c.pending}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

type Scope = Awaited<ReturnType<typeof getScopeSummary>>["scopes"][number];
const SCOPE_COLS: [string, (sc: Scope) => string | number][] = [
  ["Torneos", (sc) => sc.events],
  ["Jugadores por torneo (mediana)", (sc) => (sc.events ? sc.median_players : "—")],
  ["Jugadores únicos", (sc) => sc.unique_players],
  ["Nuevos", (sc) => sc.new_players],
  [
    "También del circuito",
    (sc) => (sc.id === null || !sc.events ? "—" : `${sc.also_circuit} de ${sc.events}`),
  ],
];

function ScopeTable({ from, to, gameId }: { from: string; to: string; gameId: string | null }) {
  const fetchSummary = useServerFn(getScopeSummary);
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ["scope-summary", from, to, gameId],
    queryFn: () => fetchSummary({ data: { date_from: from, date_to: to, game_id: gameId } }),
  });
  return (
    <section className={SECTION}>
      <h2 className="text-xl font-semibold">Circuito y ligas</h2>
      <p className="mt-1 text-sm text-foreground-secondary">
        Un torneo puede contar para el circuito y para una o más ligas, así que estas cifras no se
        suman. Mismo periodo y TCG que arriba.
      </p>
      {error ? (
        <div className="mt-4">
          <InlineError onRetry={() => void refetch()}>
            No pudimos cargar la comparación.
          </InlineError>
        </div>
      ) : isPending ? (
        <SkeletonBlock className="mt-4 h-24 w-full rounded-md" />
      ) : (
        <>
          {/* En celular, seis columnas no caben: una ficha por alcance. */}
          <ul className="mt-4 divide-y divide-border border-y border-border sm:hidden">
            {data.scopes.map((sc) => (
              <li key={sc.id ?? "circuito"} className="py-3">
                <p className="font-medium">{sc.name}</p>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  {SCOPE_COLS.map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-foreground-secondary">{label}</dt>
                      <dd className="font-mono-stat tabular-nums">{value(sc)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
          <div className="mt-4 hidden overflow-x-auto sm:block">
            <table className="w-full text-sm">
              <thead className="border-y border-border text-left text-foreground-secondary">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Alcance
                  </th>
                  {SCOPE_COLS.map(([label]) => (
                    <th key={label} scope="col" className="px-3 py-2 text-right font-medium">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.scopes.map((sc) => (
                  <tr key={sc.id ?? "circuito"}>
                    <th scope="row" className="px-3 py-2 text-left font-medium">
                      {sc.name}
                    </th>
                    {SCOPE_COLS.map(([label, value]) => (
                      <td key={label} className="px-3 py-2 text-right font-mono-stat tabular-nums">
                        {value(sc)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function StorePageViewsCard() {
  const fetchPageViews = useServerFn(getStorePageViewAnalytics);
  const [data, setData] = useState<PageViewResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    fetchPageViews({ data: { days: 30 } })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((e) => {
        if (!cancelled) {
          setData(null);
          setError((e as Error)?.message || "No se pudieron cargar las visitas.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetchPageViews]);

  return (
    <section className={SECTION}>
      <h2 className="text-xl font-semibold">Marketing</h2>
      <p className="mt-1 text-xs text-foreground-subtle">
        Últimos {data?.days ?? 30} días en la página pública de tu tienda.
      </p>
      {error ? (
        <p className="mt-4 text-sm text-muted-foreground">{error}</p>
      ) : data === null ? (
        <SkeletonBlock className="mt-4 h-40 rounded-md" />
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border pt-4 @2xl:grid-cols-3">
            <Stat label="Visitas al perfil de tienda" value={data.profile_views} />
            <Stat label="Visualizaciones de marketing" value={data.promo_views} />
            <Stat label="Clics en tu promo" value={data.promo_clicks} />
          </dl>
          {data.promo_views === 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-foreground-secondary">
              <p>Aún no hay visualizaciones de marketing. Publica una promo para tu tienda.</p>
              <Link to="/organizer/store" className={BTN_OUTLINE}>
                Ir a Mi tienda →
              </Link>
            </div>
          )}
          <p className="mt-6 text-sm font-medium text-foreground-secondary">
            Qué secciones visitan
          </p>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={data.by_section} layout="vertical" margin={{ left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} horizontal={false} />
              <XAxis type="number" allowDecimals={false} {...AXIS} />
              <YAxis type="category" dataKey="label" width={150} {...AXIS} />
              <Tooltip {...TOOLTIP} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
              <Bar
                dataKey="views"
                name="Vistas"
                fill={CHART.primary}
                radius={[0, 4, 4, 0]}
                isAnimationActive
                animationDuration={800}
              />
            </BarChart>
          </ResponsiveContainer>
        </>
      )}
    </section>
  );
}

function OrganizerAnalytics() {
  const { player, loading: roleLoading } = useNexusRole();
  const fetchAnalytics = useServerFn(getStoreAnalytics);

  const [data, setData] = useState<AnalyticsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [selectedLeagueId, setSelectedLeagueId] = useState<string | null>(null);

  const refresh = async (
    df?: string,
    dt?: string,
    gameId?: string | null,
    leagueId?: string | null,
  ) => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetchAnalytics({
        data: {
          date_from: df || undefined,
          date_to: dt || undefined,
          game_id: gameId || undefined,
          league_id: leagueId ?? null,
        },
      });
      setData(res);
      if (!df) setDateFrom(res.range.start);
      if (!dt) setDateTo(res.range.end);
    } catch {
      // Un fallo no es "sin datos": se muestra en la página con Reintentar, no en un toast.
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!player) return;
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player?.id]);

  const handleApplyRange = () => {
    void refresh(dateFrom, dateTo, selectedGameId, selectedLeagueId);
  };

  const handleGameChange = (gameId: string | null) => {
    setSelectedGameId(gameId);
    void refresh(dateFrom, dateTo, gameId, selectedLeagueId);
  };

  const handleLeagueScopeChange = (leagueId: string | null) => {
    setSelectedLeagueId(leagueId);
    void refresh(dateFrom, dateTo, selectedGameId, leagueId);
  };

  if (roleLoading || (loading && !data)) {
    return (
      <div className="@container mx-auto max-w-6xl space-y-6 p-4 md:p-6">
        {/* Header + filtros */}
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div className="space-y-2">
            <SkeletonLine width="w-64" height="h-8" />
            <SkeletonLine width="w-48" height="h-4" />
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <SkeletonBlock className="h-9 w-32 rounded-md" />
            <SkeletonBlock className="h-9 w-32 rounded-md" />
            <SkeletonBlock className="h-9 w-20 rounded-md" />
          </div>
        </div>

        {/* Filtros: liga + tcg */}
        <div className="flex flex-wrap items-end gap-3">
          <SkeletonBlock className="h-16 w-full max-w-[220px] rounded-md" />
          <SkeletonBlock className="h-16 w-full max-w-[220px] rounded-md" />
        </div>

        {/* Estado de jugadores + En el periodo */}
        {[0, 1].map((i) => (
          <div key={i} className={`${SECTION} space-y-4`}>
            <SkeletonLine width="w-56" height="h-6" />
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border pt-4 @2xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, j) => (
                <SkeletonBlock key={j} className="h-14 rounded-md" />
              ))}
            </div>
          </div>
        ))}

        {/* Gráficas: tendencia, nuevos y recurrentes, visitas, TCG */}
        {["h-64", "h-52", "h-40", "h-52"].map((h, i) => (
          <div key={i} className={`${SECTION} space-y-3`}>
            <SkeletonLine width="w-40" height="h-6" />
            <SkeletonBlock className={`${h} w-full rounded-md`} />
          </div>
        ))}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-6xl p-4 md:p-6">
        <h1 className="text-2xl font-bold md:text-3xl">Estadísticas de tu tienda</h1>
        <div className="mt-6">
          <InlineError onRetry={handleApplyRange}>No pudimos cargar tus estadísticas.</InlineError>
        </div>
      </div>
    );
  }

  return (
    <div className="@container mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold">Estadísticas de tu tienda</h1>
        <p className="text-sm text-muted-foreground">
          Visualiza la actividad y retención de tus jugadores.
        </p>
      </div>

      {failed && (
        <InlineError onRetry={handleApplyRange}>
          No pudimos aplicar estos filtros. Las cifras de abajo son del filtro anterior.
        </InlineError>
      )}

      {/* Liga (Circuito Nacional vs. ligas internas, nunca se mezclan) + TCG */}
      <ScopeFilters
        availableLeagues={data.available_leagues}
        selectedLeagueId={selectedLeagueId}
        onLeagueChange={handleLeagueScopeChange}
        games={data.game_breakdown}
        selectedGameId={selectedGameId}
        onGameChange={handleGameChange}
      />

      {/* Estado de jugadores: lo accionable va primero ("Por recuperar") */}
      <section className={SECTION}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Estado de tus jugadores</h2>
            <p className="mt-1 text-sm text-foreground-secondary">
              A fecha de hoy; no cambia con el rango de fechas.
            </p>
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <button
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-foreground-subtle hover:text-foreground sm:h-9 sm:w-9 ${FOCUS_RING}`}
                aria-label="Cómo se calcula cada estado"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-80 text-xs space-y-2">
              <p className="font-semibold">¿Cómo se calcula cada estado?</p>
              {PLAYER_STATUSES.map((s) => (
                <p key={s}>
                  <span className="font-semibold" style={{ color: PLAYER_STATUS_COLORS[s] }}>
                    {PLAYER_STATUS_LABELS[s]}:
                  </span>{" "}
                  {PLAYER_STATUS_HELP[s]}
                </p>
              ))}
            </PopoverContent>
          </Popover>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border pt-4 @2xl:grid-cols-4">
          <Stat
            lead
            label={PLAYER_STATUS_LABELS.por_recuperar}
            value={data.category_summary.por_recuperar}
          />
          {PLAYER_STATUSES.filter((s) => s !== "por_recuperar").map((s) => (
            <Stat key={s} label={PLAYER_STATUS_LABELS[s]} value={data.category_summary[s]} />
          ))}
        </dl>
        <Link to="/organizer/players" className={`${BTN_OUTLINE} mt-4`}>
          Ver mis jugadores →
        </Link>
      </section>

      {/* Todo lo de aquí abajo usa estas fechas; lo de arriba es "a fecha de hoy" y Marketing,
          al final, sus propios 30 días. Las fechas viven junto a lo que filtran. */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-border pt-6">
        <p className="text-sm text-foreground-secondary">Las fechas aplican a todo lo de abajo.</p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="date-from" className="text-xs">
              Desde
            </Label>
            <Input
              id="date-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-11 [color-scheme:dark] sm:h-9"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="date-to" className="text-xs">
              Hasta
            </Label>
            <Input
              id="date-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-11 [color-scheme:dark] sm:h-9"
            />
          </div>
          <Button onClick={handleApplyRange} disabled={loading} className="h-11 sm:h-9">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Aplicar"}
          </Button>
        </div>
      </div>

      <section className={SECTION}>
        <h2 className="text-xl font-semibold">En el periodo</h2>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border pt-4 @2xl:grid-cols-3">
          <Stat label="Jugadores únicos en el periodo" value={data.total_players} />
          <Stat
            label="Asistencias totales (todas las inscripciones)"
            value={data.total_attendance}
          />
          <Stat label="Jugadores por torneo (promedio)" value={data.avg_players_per_tournament} />
        </dl>
        {data.pending_review > 0 && (
          <p className="mt-4 text-sm text-foreground-secondary">
            {data.pending_review === 1
              ? "1 torneo en revisión todavía no se incluye."
              : `${data.pending_review} torneos en revisión todavía no se incluyen.`}{" "}
            Cuenta cuando se apruebe.
          </p>
        )}
      </section>

      {/* Asistencia por torneo: una barra por evento, sin semanas vacías que parezcan caídas */}
      <AttendanceByEvent events={data.events} />

      {/* Jugadores nuevos vs. los que regresan por semana */}
      <div className={SECTION}>
        <h2 className="text-xl font-semibold mb-1">Nuevos y los que regresan</h2>
        <p className="mb-3 text-sm text-foreground-secondary">
          Por semana con torneo. Nuevo = primera vez que juega en esta tienda. Bajas (en negativo) =
          jugadores que esa semana cumplen 3 torneos de la tienda sin venir (pasan a "Por
          recuperar").
        </p>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart
            // Solo semanas con asistencia: una semana sin torneo en cero parece una caída.
            data={data.attendance_trend.filter((w) => w.new_players + w.returning_players > 0)}
            barCategoryGap="30%"
            stackOffset="sign"
          >
            <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="week_start" tickFormatter={fmtDay} {...AXIS} />
            <YAxis allowDecimals={false} {...AXIS} />
            <ReferenceLine y={0} stroke="var(--foreground-subtle)" strokeWidth={1.5} />
            <Tooltip
              {...TOOLTIP}
              cursor={{ fill: "rgba(255,255,255,0.04)" }}
              labelFormatter={(label) => `Semana del ${fmtDay(String(label))}`}
              formatter={(value, name) => {
                const label =
                  name === "new_players"
                    ? "Nuevos"
                    : name === "returning_players"
                      ? "Recurrentes"
                      : "Bajas";
                return [name === "churned_players" ? Math.abs(Number(value)) : value, label];
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: 12 }}
              formatter={(value) =>
                value === "new_players"
                  ? "Nuevos"
                  : value === "returning_players"
                    ? "Recurrentes"
                    : "Bajas"
              }
            />
            <Bar
              dataKey="new_players"
              name="new_players"
              stackId="a"
              fill={CHART.primary}
              radius={[0, 0, 4, 4]}
            />
            <Bar
              dataKey="returning_players"
              name="returning_players"
              stackId="a"
              fill={CHART.muted}
              radius={[4, 4, 0, 0]}
            />
            <Bar
              dataKey="churned_players"
              name="churned_players"
              stackId="a"
              fill={CHART.warning}
              radius={[0, 0, 4, 4]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* ¿Vuelven los que vienen por primera vez? */}
      <ReturnTable cohorts={data.return_cohorts} />

      {/* Circuito y cada liga por separado: un torneo puede contar en varios */}
      {data.available_leagues.length > 0 && (
        <ScopeTable from={data.range.start} to={data.range.end} gameId={selectedGameId} />
      )}

      {/* Desglose por TCG: con un solo TCG (o filtrado a uno) repetiría "En el periodo". */}
      {data.game_breakdown.length > 1 && !selectedGameId && (
        <section className={SECTION}>
          <h2 className="text-xl font-semibold">Por TCG</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-y border-border text-left text-foreground-secondary">
                <tr>
                  <th scope="col" className="px-2 py-2 font-medium sm:px-3">
                    TCG
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-medium sm:px-3">
                    Jugadores únicos
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-medium sm:px-3">
                    Asistencias
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.game_breakdown.map((g) => (
                  <tr key={g.game_name}>
                    <th scope="row" className="px-2 py-2 text-left font-medium sm:px-3">
                      {g.game_name}
                    </th>
                    <td className="px-2 py-2 text-right font-mono-stat tabular-nums sm:px-3">
                      {g.players}
                    </td>
                    <td className="px-2 py-2 text-right font-mono-stat tabular-nums sm:px-3">
                      {g.total_entries}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Visitas a la página pública: ventana fija de 30 días, por eso va al final y aparte. */}
      <div className="border-t border-border pt-6">
        <StorePageViewsCard />
      </div>
    </div>
  );
}
