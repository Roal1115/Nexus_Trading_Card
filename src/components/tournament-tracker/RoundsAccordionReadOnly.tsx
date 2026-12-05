import { PerformanceTrackerSkeleton } from "@/components/ui/skeleton-loader";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { tournamentRoundsQuery } from "@/lib/dashboard-queries";
import { AppealForm } from "@/components/tournament-tracker/AppealForm";
import { cleanLeaderName, fmtRecord } from "@/components/tournament-tracker/round-ui";
import { AnimatePresence } from "framer-motion";
import { confirmRoundResult } from "@/lib/nexus-tournament-tracker.functions";
import { BTN_OUTLINE, InlineError } from "@/components/stores/store-ui";
import {
  ChevronDown,
  Pencil,
  Plus,
  ShieldQuestion,
  Swords,
  TrendingDown,
  Scale,
  CheckCircle2,
} from "lucide-react";

function SummaryCard({
  summary,
  leader,
}: {
  summary: {
    store_name: string | null;
    tournament_date: string;
    wins: number;
    losses: number;
    win_rate: number | null;
    toughest_opponent_tag: string | null;
    toughest_opponent_rank: number | null;
  };
  leader: { base_name: string; card_image: string | null } | null;
}) {
  const dateLabel = new Date(summary.tournament_date + "T12:00:00").toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });

  return (
    <div className="border-b border-border pb-4">
      <p className="text-sm font-bold text-foreground">{summary.store_name ?? "—"}</p>
      <p className="text-xs text-foreground-subtle">{dateLabel}</p>

      <div className="mt-3 flex items-center gap-3">
        {leader?.card_image ? (
          <img
            src={leader.card_image}
            alt={leader.base_name}
            className="h-14 w-10 flex-shrink-0 rounded-md border border-border object-cover"
          />
        ) : (
          <div className="flex h-14 w-10 flex-shrink-0 items-center justify-center rounded-md border border-border bg-secondary">
            <ShieldQuestion size={16} className="text-foreground-subtle" />
          </div>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            {leader?.base_name ?? "Sin leader"}
          </p>
          <p className="mt-0.5 font-mono-stat text-xl font-bold text-foreground">
            {fmtRecord(summary.wins, summary.losses)}
            {summary.win_rate !== null && (
              <span className="ml-2 text-sm font-semibold text-foreground-secondary">
                {summary.win_rate}%
              </span>
            )}
          </p>
        </div>
      </div>

      {summary.toughest_opponent_tag && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-foreground-secondary">
          <TrendingDown size={12} className="flex-shrink-0 text-foreground-subtle" aria-hidden />
          Rival más difícil:
          <span className="font-semibold text-foreground">{summary.toughest_opponent_tag}</span>
          {summary.toughest_opponent_rank && (
            <span className="text-foreground-subtle">
              (#{summary.toughest_opponent_rank} nacional)
            </span>
          )}
        </p>
      )}
    </div>
  );
}

type RoundWithLeaders = {
  id?: string;
  round_number: number;
  is_bye: boolean;
  opponent_player_id: string | null;
  player_leader: {
    id: string;
    card_name: string;
    base_name: string;
    card_image: string | null;
    colors?: string[] | null;
    card_image_id?: string | null;
    set_code?: string | null;
    card_set_id?: string | null;
  } | null;
  opponent_leader: {
    id: string;
    card_name: string;
    base_name: string;
    card_image: string | null;
    colors?: string[] | null;
    card_image_id?: string | null;
    set_code?: string | null;
    card_set_id?: string | null;
  } | null;
  won_die_roll: boolean | null;
  turn_order: "first" | "second" | null;
  won_match: boolean | null;
  notes: string | null;
  is_auto_populated?: boolean;
  status?: string;
};

function RoundAccordionItem({
  round,
  opponentTag,
  gameId,
  onAppealSubmitted,
  onConfirmed,
  canAppeal,
}: {
  round: RoundWithLeaders;
  opponentTag: string;
  gameId: string;
  onAppealSubmitted: () => void;
  onConfirmed: () => void;
  /** Plazo de edición abierto: apelar solo dentro de los 7 días. */
  canAppeal: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [showAppealForm, setShowAppealForm] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const confirmRound = useServerFn(confirmRoundResult);
  const underAppeal = round.status === "under_appeal";
  const isConfirmed = round.status === "confirmed";

  const handleConfirm = async () => {
    if (!round.id) return;
    setConfirming(true);
    try {
      await confirmRound({ data: { round_id: round.id } });
      onConfirmed();
    } catch {
      // silencioso — el reload en onConfirmed actualiza el estado
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div>
      {/* Header — toggle */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between py-2.5 text-left"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span className="w-6 shrink-0 font-mono-stat text-xs font-bold text-foreground-subtle">
            R{round.round_number}
          </span>
          <div className="min-w-0 flex-1">
            <span className="text-sm text-foreground-secondary">
              {round.is_bye
                ? "Bye"
                : `vs ${round.opponent_leader ? cleanLeaderName(round.opponent_leader.base_name) : opponentTag}`}
            </span>
            {!open && !round.is_bye && (
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="w-full text-xs text-foreground-subtle">
                  Oponente:{" "}
                  <span className="text-foreground-secondary">
                    {opponentTag !== "—" ? opponentTag : "Sin registrar"}
                  </span>
                </span>
                {round.won_die_roll !== null && (
                  <span className="text-xs text-foreground-subtle">
                    Dado:{" "}
                    <span className="text-foreground-secondary">
                      {round.won_die_roll ? "Yo" : "Oponente"}
                    </span>
                  </span>
                )}
                {round.turn_order !== null && (
                  <span className="text-xs text-foreground-subtle">
                    Turno:{" "}
                    <span className="text-foreground-secondary">
                      {round.turn_order === "first" ? "Primero" : "Segundo"}
                    </span>
                  </span>
                )}
                {round.notes && (
                  <span className="text-xs italic text-foreground-subtle truncate max-w-[160px]">
                    "{round.notes}"
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 ml-2">
          {underAppeal ? (
            <span className="text-xs font-semibold text-warning">En revisión</span>
          ) : (
            round.won_match !== null && (
              <span
                className={`w-4 text-center font-mono-stat text-sm font-bold ${
                  round.won_match ? "text-success" : "text-danger"
                }`}
                aria-label={round.won_match ? "Victoria" : "Derrota"}
              >
                {round.won_match ? "V" : "D"}
              </span>
            )
          )}
          <ChevronDown
            size={14}
            className={`text-foreground-secondary transition-transform ${open ? "rotate-180" : ""}`}
          />
        </div>
      </button>

      {/* Appeal visible cuando está colapsado — FUERA del button */}
      {!open &&
        !round.is_bye &&
        round.is_auto_populated &&
        !underAppeal &&
        !isConfirmed &&
        canAppeal && (
          <div className="pb-2.5">
            <button
              type="button"
              onClick={() => setShowAppealForm(true)}
              className="flex items-center gap-1 text-xs text-warning hover:underline"
            >
              <Scale size={12} />
              ¿No estás de acuerdo con el resultado? Apela aquí
            </button>
          </div>
        )}

      {/* Contenido expandido */}
      {open && (
        <div className="animate-in fade-in-0 slide-in-from-top-1 duration-200 pb-3">
          {!round.is_bye ? (
            <div className="flex items-center justify-center gap-4">
              <div className="flex flex-col items-center gap-1.5">
                {round.player_leader?.card_image ? (
                  <img
                    src={round.player_leader.card_image}
                    alt={round.player_leader.card_name}
                    className="h-28 w-auto rounded-md border border-border"
                  />
                ) : (
                  <div className="flex h-28 w-20 items-center justify-center rounded-md border border-border bg-secondary">
                    <ShieldQuestion size={20} className="text-foreground-subtle" />
                  </div>
                )}
                <span className="max-w-[84px] truncate text-xs text-foreground-secondary">
                  {round.player_leader?.base_name ?? "Sin leader"}
                </span>
              </div>
              <Swords size={18} className="text-foreground-subtle" />
              <div className="flex flex-col items-center gap-1.5">
                {round.opponent_leader?.card_image ? (
                  <img
                    src={round.opponent_leader.card_image}
                    alt={round.opponent_leader.card_name}
                    className="h-28 w-auto rounded-md border border-border"
                  />
                ) : (
                  <div className="flex h-28 w-20 items-center justify-center rounded-md border border-border bg-secondary">
                    <ShieldQuestion size={20} className="text-foreground-subtle" />
                  </div>
                )}
                <span className="max-w-[84px] truncate text-xs text-foreground-secondary">
                  {round.opponent_leader?.base_name ?? "Sin leader"}
                </span>
              </div>
            </div>
          ) : (
            <p className="py-2 text-center text-sm text-foreground-secondary">
              Bye — victoria automática
            </p>
          )}
          {!round.is_bye && (
            <p className="mt-3 flex gap-4 text-xs text-foreground-secondary">
              <span>
                Dado:{" "}
                <span className="text-foreground">
                  {round.won_die_roll === null ? "—" : round.won_die_roll ? "Yo" : "Oponente"}
                </span>
              </span>
              <span>
                Turno:{" "}
                <span className="text-foreground">
                  {round.turn_order === "first"
                    ? "Primero"
                    : round.turn_order === "second"
                      ? "Segundo"
                      : "—"}
                </span>
              </span>
            </p>
          )}
          {round.notes && (
            <p className="mt-2 text-xs text-foreground-secondary italic">{round.notes}</p>
          )}
          {round.is_auto_populated && !underAppeal && !isConfirmed && (
            <div className="mt-3 flex flex-col gap-2">
              {/* Aceptar resultado */}
              <button
                type="button"
                onClick={handleConfirm}
                disabled={confirming}
                className={`${BTN_OUTLINE} w-full`}
              >
                <CheckCircle2 size={14} className="flex-shrink-0 text-success" aria-hidden />
                {confirming ? "Confirmando…" : "Aceptar resultados"}
              </button>
              {/* Apelar */}
              {canAppeal && (
                <button
                  type="button"
                  onClick={() => setShowAppealForm(true)}
                  className="flex items-center justify-center gap-1 text-xs text-warning hover:underline"
                >
                  <Scale size={12} />
                  ¿No estás de acuerdo? Apela aquí
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {showAppealForm && round.id && (
          <AppealForm
            key="appeal-form"
            roundId={round.id}
            gameId={gameId}
            currentPlayerLeader={round.player_leader}
            currentOpponentLeader={round.opponent_leader}
            currentWonMatch={round.won_match}
            currentWonDieRoll={round.won_die_roll}
            currentTurnOrder={round.turn_order}
            onClose={() => setShowAppealForm(false)}
            onSubmitted={onAppealSubmitted}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

export function RoundsAccordionReadOnly({
  tournamentId,
  gameId,
  onAddTracker,
}: {
  tournamentId: string;
  gameId: string;
  // Cuando se pasa, habilita el flujo "editar tracker sin salir del modal
  // de detalle" — antes la única forma de registrar rondas era cerrar este
  // panel de solo-lectura y abrir el Performance Tracker como otro modal
  // aparte, perdiendo el contexto del torneo que se estaba viendo.
  onAddTracker?: () => void;
}) {
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [rounds, setRounds] = useState<RoundWithLeaders[]>([]);
  const [opponentMap, setOpponentMap] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState<{
    store_name: string | null;
    tournament_date: string;
    wins: number;
    losses: number;
    win_rate: number | null;
    toughest_opponent_tag: string | null;
    toughest_opponent_rank: number | null;
  } | null>(null);
  const [editWindow, setEditWindow] = useState<{ open: boolean; daysLeft: number | null }>({
    open: true,
    daysLeft: null,
  });
  const [leader, setLeader] = useState<{ base_name: string; card_image: string | null } | null>(
    null,
  );

  // Sin argumento aprovecha la consulta lanzada al abrir el modal; tras un cambio pide datos frescos.
  const reload = (fresh = false) => {
    setLoading(true);
    setFailed(false);
    queryClient
      .fetchQuery({ ...tournamentRoundsQuery(tournamentId), staleTime: fresh ? 0 : 30_000 })
      .then((res: any) => {
        setRounds(res.rounds ?? []);
        setSummary(res.summary ?? null);
        setLeader(res.my_tournament_leader ?? null);
        setEditWindow(res.edit_window ?? { open: true, daysLeft: null });
        const map: Record<string, string> = {};
        for (const o of res.opponents ?? []) map[o.id] = o.geek_tag;
        setOpponentMap(map);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentId]);

  if (loading) {
    return <PerformanceTrackerSkeleton />;
  }

  if (failed) {
    return (
      <div className="py-6">
        <InlineError onRetry={() => reload(true)}>No pudimos cargar tus rondas.</InlineError>
      </div>
    );
  }

  if (rounds.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <p className="text-sm text-foreground-secondary">
          Aún no has registrado rondas para este torneo.
        </p>
        {onAddTracker && editWindow.open && (
          <button
            type="button"
            onClick={onAddTracker}
            className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-4 py-2 text-xs font-semibold text-primary transition hover:border-primary hover:bg-primary hover:text-primary-foreground"
          >
            <Plus size={14} /> Agregar tracker
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {summary && (
        <div className="relative">
          <SummaryCard summary={summary} leader={leader} />
          {onAddTracker && editWindow.open && (
            <button
              type="button"
              onClick={onAddTracker}
              title="Editar rondas de este torneo"
              className="absolute right-0 top-0 flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs font-semibold text-foreground-secondary transition hover:border-primary/40 hover:text-primary"
            >
              <Pencil size={11} /> Editar
              {editWindow.daysLeft !== null && (
                <span className="font-normal text-foreground-subtle">
                  ·{" "}
                  {editWindow.daysLeft === 1 ? "queda 1 día" : `quedan ${editWindow.daysLeft} días`}
                </span>
              )}
            </button>
          )}
        </div>
      )}
      <div className="divide-y divide-border">
        {rounds.map((r) => (
          <RoundAccordionItem
            key={r.id ?? `r-${r.round_number}`}
            round={r}
            opponentTag={r.opponent_player_id ? (opponentMap[r.opponent_player_id] ?? "—") : "—"}
            gameId={gameId}
            onAppealSubmitted={() => reload(true)}
            onConfirmed={() => reload(true)}
            canAppeal={editWindow.open}
          />
        ))}
      </div>
    </div>
  );
}
