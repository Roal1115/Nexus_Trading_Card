import { toLocalDateStr } from "@/lib/utils";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Loader2, RotateCcw, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  getOrganizerCalendar,
  upsertLeagueScheduleOverride,
  deleteLeagueScheduleOverride,
} from "@/lib/nexus-organizer.functions";
import { BlockSelect } from "@/components/ui/block-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CANCELLED_TILE_CLASS } from "@/lib/game-colors";
import { CancelOccurrenceSection, FichaSection } from "@/components/calendar/occurrence-panel";
import { SlotRsvpList } from "@/components/calendar/slot-rsvp";
import {
  BTN_OUTLINE,
  BTN_PRIMARY,
  FOCUS_RING,
  InlineError,
  SURFACE,
} from "@/components/stores/store-ui";

export const Route = createFileRoute("/organizer/calendar")({
  head: () => ({ meta: [{ title: "Calendario — Nexus" }] }),
  // ?week=YYYY-MM-DD (lunes): abre esa semana, p. ej. desde un torneo atrasado en Inicio.
  validateSearch: (s: Record<string, unknown>): { week?: string } =>
    typeof s.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.week) ? { week: s.week } : {},
  component: OrganizerCalendarPage,
});

const DAY_NAMES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const DEFAULT_HOURS = { from: 13, to: 23 };

type CalEntry = {
  id: string;
  store_id: string;
  store_name: string;
  city: string;
  zone: string;
  game_id: string;
  game_name: string;
  day_of_week: number;
  date: string;
  start_time: string;
  is_today: boolean;
  is_future: boolean;
  report_status: "submitted" | "overdue" | "pending" | "upcoming" | "cancelled";
  cancellation_reason: string | null;
  has_ended: boolean;
  is_ongoing: boolean;
  league_id: string | null;
  league_name: string | null;
  league_schedule_id: string | null;
  override_label: string | null;
  is_override: boolean;
};

type CalData = {
  week_start: string;
  week_end: string;
  entries: CalEntry[];
  stats: {
    total_overdue: number;
    uploaded_so_far: number;
    days_elapsed: number;
    total_expected: number;
  };
};

const hourOf = (e: CalEntry) => parseInt(String(e.start_time).split(":")[0], 10);
const titleOf = (e: CalEntry) => e.override_label || e.game_name;
const longDate = (date: string) =>
  new Date(date + "T12:00:00").toLocaleDateString("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });

/** El estado que el organizador tiene que ver, en texto (no solo en color). */
function statusOf(e: CalEntry): { text: string; className: string } | null {
  if (e.cancellation_reason) return { text: "Cancelado", className: "text-destructive" };
  if (e.report_status === "overdue") return { text: "Sin resultados", className: "text-warning" };
  if (e.report_status === "submitted")
    return { text: "Resultados subidos", className: "text-foreground-secondary" };
  return null;
}

const needsUpload = (e: CalEntry) => e.report_status === "overdue";

function OrganizerCalendarPage() {
  const fetchCalendar = useServerFn(getOrganizerCalendar);
  const upsertOverrideFn = useServerFn(upsertLeagueScheduleOverride);
  const deleteOverrideFn = useServerFn(deleteLeagueScheduleOverride);
  // "" = semana actual; el servidor decide cuál es y responde con su week_start.
  const [weekStart, setWeekStart] = useState<string>(Route.useSearch().week ?? "");
  const [gameFilter, setGameFilter] = useState<string>("all");

  const [editingEntry, setEditingEntry] = useState<CalEntry | null>(null);
  const [rsvpEntry, setRsvpEntry] = useState<CalEntry | null>(null);
  const [editForm, setEditForm] = useState({ label: "", start_time: "" });
  const [savingOverride, setSavingOverride] = useState(false);

  // Una consulta por semana: una respuesta lenta de otra semana no puede pisar a la visible.
  const {
    data: calData,
    error,
    isPending,
    refetch,
  } = useQuery({
    queryKey: ["organizer-calendar", weekStart],
    queryFn: () =>
      fetchCalendar({
        data: weekStart ? { week_start: weekStart } : {},
      } as any) as Promise<CalData>,
  });
  const reload = () => void refetch();
  const shownWeek = calData?.week_start ?? weekStart;

  function openEdit(entry: CalEntry) {
    setEditingEntry(entry);
    setEditForm({ label: entry.override_label ?? "", start_time: entry.start_time });
  }

  async function handleSaveOverride() {
    if (!editingEntry?.league_schedule_id) return;
    setSavingOverride(true);
    try {
      await upsertOverrideFn({
        data: {
          league_schedule_id: editingEntry.league_schedule_id,
          occurrence_date: editingEntry.date,
          start_time: editForm.start_time || null,
          label: editForm.label.trim() || null,
        },
      });
      toast.success("Ocurrencia actualizada.");
      setEditingEntry(null);
      reload();
    } catch (e) {
      toast.error(String((e as Error).message ?? e));
    } finally {
      setSavingOverride(false);
    }
  }

  async function handleResetOverride() {
    if (!editingEntry?.league_schedule_id) return;
    setSavingOverride(true);
    try {
      await deleteOverrideFn({
        data: {
          league_schedule_id: editingEntry.league_schedule_id,
          occurrence_date: editingEntry.date,
        },
      });
      toast.success("Restablecido al horario normal.");
      setEditingEntry(null);
      reload();
    } catch (e) {
      toast.error(String((e as Error).message ?? e));
    } finally {
      setSavingOverride(false);
    }
  }

  const navigateWeek = (dir: -1 | 1) => {
    if (!shownWeek) return;
    const d = new Date(shownWeek + "T00:00:00");
    d.setDate(d.getDate() + dir * 7);
    setWeekStart(toLocalDateStr(d));
  };

  const weekDates = useMemo(() => {
    if (!shownWeek) return [] as Date[];
    const monday = new Date(shownWeek + "T00:00:00");
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return d;
    });
  }, [shownWeek]);

  const filteredEntries = useMemo<CalEntry[]>(() => {
    if (!calData?.entries) return [];
    return calData.entries.filter((e) => gameFilter === "all" || e.game_id === gameFilter);
  }, [calData, gameFilter]);

  const uniqueGames = useMemo(
    () =>
      Array.from(
        new Map(
          (calData?.entries ?? []).map((e) => [e.game_id, { id: e.game_id, name: e.game_name }]),
        ).values(),
      ),
    [calData],
  );

  // Las horas se abren si hay un torneo fuera del rango habitual (p. ej. un domingo a las 11:00).
  const hours = useMemo(() => {
    const hs = filteredEntries.map(hourOf).filter((h) => Number.isFinite(h));
    const from = Math.min(DEFAULT_HOURS.from, ...hs);
    const to = Math.max(DEFAULT_HOURS.to, ...hs);
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  }, [filteredEntries]);

  const calendarGrid = useMemo(() => {
    const grid: Record<number, Record<number, CalEntry[]>> = {};
    for (let d = 0; d <= 6; d++) {
      grid[d] = {};
      for (const h of hours) grid[d][h] = [];
    }
    filteredEntries.forEach((e) => {
      const colIndex = e.day_of_week === 0 ? 6 : e.day_of_week - 1;
      grid[colIndex]?.[hourOf(e)]?.push(e);
    });
    return grid;
  }, [filteredEntries, hours]);

  const agendaDays = useMemo(
    () =>
      weekDates
        .map((d) => ({
          date: d,
          entries: filteredEntries
            .filter((e) => e.date === toLocalDateStr(d))
            .sort((a, b) => a.start_time.localeCompare(b.start_time)),
        }))
        .filter((day) => day.entries.length > 0),
    [weekDates, filteredEntries],
  );

  const stats = calData?.stats;
  const overdue = stats?.total_overdue ?? 0;
  const todayStr = toLocalDateStr(new Date());
  const openEntry = (e: CalEntry) => (e.league_schedule_id ? openEdit(e) : setRsvpEntry(e));

  const tileLabel = (e: CalEntry) =>
    [titleOf(e), longDate(e.date), e.start_time, e.league_name, statusOf(e)?.text]
      .filter(Boolean)
      .join(", ");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Calendario de mi tienda</h1>
        <p className="text-sm text-foreground-secondary mt-1">
          Revisa qué torneos ya tienen resultados y cancela o ajusta una fecha. Las ligas internas
          se editan por fecha.
        </p>
      </div>

      <div className={`${SURFACE} p-4 sm:p-6 space-y-4`}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Semana anterior"
              onClick={() => navigateWeek(-1)}
              className={`${BTN_OUTLINE} w-11 px-0 sm:w-9`}
            >
              <ChevronLeft size={18} aria-hidden />
            </button>
            <div className="min-w-[150px] px-2 text-center text-sm font-medium text-foreground">
              {weekDates[0]?.toLocaleDateString("es-MX", { day: "numeric", month: "short" })} —{" "}
              {weekDates[6]?.toLocaleDateString("es-MX", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </div>
            <button
              type="button"
              aria-label="Semana siguiente"
              onClick={() => navigateWeek(1)}
              className={`${BTN_OUTLINE} w-11 px-0 sm:w-9`}
            >
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
          {weekStart && (
            <button type="button" onClick={() => setWeekStart("")} className={BTN_OUTLINE}>
              Hoy
            </button>
          )}
          {uniqueGames.length > 1 && (
            <div className="w-44" aria-label="Filtrar por TCG" role="group">
              <BlockSelect
                value={gameFilter === "all" ? null : gameFilter}
                onChange={(v) => setGameFilter(v ?? "all")}
                placeholder="Todos los TCGs"
                options={uniqueGames.map((g) => ({ value: g.id, label: g.name }))}
              />
            </div>
          )}
          {isPending && (
            <span
              role="status"
              className="inline-flex items-center gap-2 text-sm text-foreground-secondary"
            >
              <Loader2 size={14} className="animate-spin" aria-hidden /> Cargando semana…
            </span>
          )}
        </div>

        {error ? (
          <InlineError onRetry={reload}>No pudimos cargar el calendario.</InlineError>
        ) : (
          stats && (
            <dl className="flex flex-wrap gap-x-5 gap-y-3">
              <div>
                <dt className="text-sm text-foreground-secondary">Sin resultados</dt>
                <dd
                  className={`font-mono-stat font-semibold tabular-nums ${
                    overdue > 0 ? "text-3xl text-warning" : "text-xl text-foreground"
                  }`}
                >
                  {overdue}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-foreground-secondary">Subidos de los que ya pasaron</dt>
                <dd className="font-mono-stat text-xl font-semibold tabular-nums text-foreground">
                  {stats.uploaded_so_far} de {stats.days_elapsed}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-foreground-secondary">Torneos esta semana</dt>
                <dd className="font-mono-stat text-xl font-semibold tabular-nums text-foreground">
                  {calData.entries.length}
                </dd>
              </div>
            </dl>
          )
        )}
      </div>

      {!error && (
        <>
          {/* Móvil: agenda vertical; todo el evento es el botón. */}
          <div className={`${SURFACE} md:hidden`} aria-busy={isPending}>
            {isPending ? (
              <div className="space-y-3 p-4">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-11 animate-pulse rounded-md bg-secondary" />
                ))}
              </div>
            ) : agendaDays.length === 0 ? (
              <p className="p-4 text-sm text-foreground-secondary">No hay torneos esta semana.</p>
            ) : (
              <ul className="divide-y divide-border">
                {agendaDays.map(({ date, entries }) => {
                  const isToday = toLocalDateStr(date) === todayStr;
                  return (
                    <li key={date.toISOString()} className={isToday ? "bg-primary/5" : ""}>
                      <h2 className="px-4 pt-3 text-sm font-semibold text-foreground">
                        {isToday && <span className="text-primary">Hoy · </span>}
                        {date.toLocaleDateString("es-MX", {
                          weekday: "long",
                          day: "numeric",
                          month: "short",
                        })}
                      </h2>
                      <ul className="p-2">
                        {entries.map((e) => {
                          const status = statusOf(e);
                          return (
                            <li key={e.id}>
                              <button
                                type="button"
                                onClick={() => openEntry(e)}
                                aria-label={tileLabel(e)}
                                className={`flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-white/5 ${FOCUS_RING}`}
                              >
                                <span className="w-12 shrink-0 font-mono-stat text-sm tabular-nums text-foreground-secondary">
                                  {e.start_time}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span
                                    className={`block truncate text-sm font-semibold ${
                                      e.cancellation_reason
                                        ? "text-destructive line-through"
                                        : "text-foreground"
                                    }`}
                                  >
                                    {titleOf(e)}
                                  </span>
                                  {e.league_name && (
                                    <span className="block truncate text-xs text-foreground-secondary">
                                      Liga · {e.league_name}
                                    </span>
                                  )}
                                </span>
                                {status && (
                                  <span
                                    className={`shrink-0 text-xs font-medium ${status.className}`}
                                  >
                                    {status.text}
                                  </span>
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Escritorio: rejilla semanal. */}
          <div
            className={`${SURFACE} hidden overflow-hidden md:block ${isPending ? "opacity-50" : ""}`}
            aria-busy={isPending}
          >
            <div
              style={{ display: "grid", gridTemplateColumns: "56px repeat(7, 1fr)" }}
              className="border-b border-border"
            >
              <div className="border-r border-border" />
              {weekDates.map((d, i) => {
                const isToday = toLocalDateStr(d) === todayStr;
                return (
                  <div
                    key={i}
                    className={`p-2 text-center border-l border-border ${
                      isToday ? "bg-primary/10" : ""
                    }`}
                    style={{ minWidth: 0 }}
                  >
                    <div className="text-xs text-foreground-secondary">{DAY_NAMES[d.getDay()]}</div>
                    <div
                      className={`font-mono-stat text-sm font-semibold ${isToday ? "text-primary" : "text-foreground"}`}
                    >
                      {d.getDate()}
                    </div>
                  </div>
                );
              })}
            </div>

            {hours.map((hour) => (
              <div
                key={hour}
                style={{ display: "grid", gridTemplateColumns: "56px repeat(7, 1fr)" }}
                className="border-b border-border last:border-b-0"
              >
                <div className="p-2 font-mono-stat text-xs text-foreground-secondary text-right border-r border-border">
                  {hour}:00
                </div>
                {[0, 1, 2, 3, 4, 5, 6].map((colIdx) => {
                  const cellEntries = calendarGrid[colIdx]?.[hour] ?? [];
                  return (
                    <div
                      key={colIdx}
                      className="min-h-[56px] p-1 border-l border-border"
                      style={{ minWidth: 0, overflow: "hidden" }}
                    >
                      {cellEntries.map((e) => {
                        const status = statusOf(e);
                        return (
                          <button
                            type="button"
                            key={e.id}
                            onClick={() => openEntry(e)}
                            aria-label={tileLabel(e)}
                            title={tileLabel(e)}
                            className={`w-full text-left rounded-md px-1.5 py-1 mb-0.5 border transition hover:bg-white/5 ${FOCUS_RING} ${
                              e.cancellation_reason
                                ? CANCELLED_TILE_CLASS
                                : needsUpload(e)
                                  ? "bg-card border-warning/50"
                                  : "bg-card border-border"
                            }`}
                          >
                            <div
                              className={`text-xs font-semibold truncate ${e.cancellation_reason ? "text-destructive line-through" : "text-foreground"}`}
                            >
                              {titleOf(e)}
                            </div>
                            <div className="text-xs text-foreground-secondary truncate">
                              {e.start_time}
                              {e.is_override && " · editado"}
                            </div>
                            {e.league_name && (
                              <div className="text-xs text-foreground-secondary truncate">
                                Liga · {e.league_name}
                              </div>
                            )}
                            {status && (
                              <div className={`text-xs font-medium truncate ${status.className}`}>
                                {status.text}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </>
      )}

      <Dialog open={rsvpEntry !== null} onOpenChange={(o) => !o && setRsvpEntry(null)}>
        <DialogContent className="z-[90] max-h-dvh overflow-y-auto sm:max-h-[calc(100dvh-2rem)]">
          <DialogHeader>
            <DialogTitle>{rsvpEntry && titleOf(rsvpEntry)}</DialogTitle>
            {rsvpEntry && (
              <p className="text-sm text-foreground-secondary first-letter:uppercase">
                {longDate(rsvpEntry.date)} · {rsvpEntry.start_time}
              </p>
            )}
          </DialogHeader>
          {rsvpEntry && (
            <div className="space-y-4">
              <UploadPrompt entry={rsvpEntry} />
              <CancelOccurrenceSection
                entry={rsvpEntry}
                onSaved={() => {
                  reload();
                  setRsvpEntry(null);
                }}
              />
              <FichaSection entry={rsvpEntry} />
              <SlotRsvpList slot={rsvpEntry} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Editar una sola ocurrencia de un horario de liga interna */}
      <Dialog open={editingEntry !== null} onOpenChange={(o) => !o && setEditingEntry(null)}>
        <DialogContent className="z-[90] max-h-dvh overflow-y-auto sm:max-h-[calc(100dvh-2rem)]">
          <DialogHeader>
            <DialogTitle>{editingEntry?.league_name}</DialogTitle>
            {editingEntry && (
              <p className="text-sm text-foreground-secondary first-letter:uppercase">
                {longDate(editingEntry.date)} · {editingEntry.start_time}
              </p>
            )}
          </DialogHeader>
          {editingEntry && (
            <div className="space-y-4">
              <UploadPrompt entry={editingEntry} />
              <CancelOccurrenceSection
                entry={editingEntry}
                onSaved={() => {
                  reload();
                  setEditingEntry(null);
                }}
              />
              <FichaSection entry={editingEntry} />
              <p className="text-xs text-foreground-secondary">
                Este cambio aplica solo a esta fecha. El horario recurrente (
                {editingEntry.game_name}, todos los {DAY_NAMES[editingEntry.day_of_week]}) no se
                modifica.
              </p>
              <div className="space-y-2">
                <Label htmlFor="override-label">Nombre especial (opcional)</Label>
                <Input
                  id="override-label"
                  value={editForm.label}
                  placeholder={editingEntry.game_name}
                  onChange={(e) => setEditForm((f) => ({ ...f, label: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="override-time">Hora</Label>
                <Input
                  id="override-time"
                  type="time"
                  value={editForm.start_time}
                  onChange={(e) => setEditForm((f) => ({ ...f, start_time: e.target.value }))}
                />
              </div>
            </div>
          )}
          <DialogFooter className="flex-row items-center justify-between sm:justify-between">
            {editingEntry?.is_override ? (
              <button
                type="button"
                onClick={handleResetOverride}
                disabled={savingOverride}
                className={BTN_OUTLINE}
              >
                <RotateCcw size={14} aria-hidden />
                Restablecer al horario normal
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button
                variant="ghost"
                onClick={() => setEditingEntry(null)}
                disabled={savingOverride}
              >
                Cancelar
              </Button>
              <Button onClick={handleSaveOverride} disabled={savingOverride} className="gap-2">
                {savingOverride && <Loader2 className="animate-spin" size={16} aria-hidden />}
                {savingOverride ? "Guardando…" : "Guardar"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Un torneo que ya terminó sin resultados: la acción principal es subirlos. */
function UploadPrompt({ entry }: { entry: CalEntry }) {
  if (!needsUpload(entry)) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
      <p className="text-sm text-warning">Este torneo ya terminó y aún no tiene resultados.</p>
      <Link
        to="/organizer/new"
        search={{ game: entry.game_id, date: entry.date }}
        className={BTN_PRIMARY}
      >
        <Upload size={16} aria-hidden /> Subir resultados
      </Link>
    </div>
  );
}
