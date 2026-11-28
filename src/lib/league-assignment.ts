// Circuito y ligas de un torneo. `league_id` null = cuenta para el circuito;
// las ligas viven en store_league_tournaments. Check: scripts/league-assignment.check.mts

export function assignLeagues(input: {
  counts_for_circuit: boolean;
  league_ids: string[];
}): { league_id: string | null; link_ids: string[] } | { error: string } {
  const link_ids = [...new Set(input.league_ids)];
  if (input.counts_for_circuit) return { league_id: null, link_ids };
  if (!link_ids.length) return { error: "Elige el Circuito Nacional o al menos una liga" };
  return { league_id: link_ids[0], link_ids };
}

// Liga principal tras quitar vínculos. Un torneo de solo ligas nunca queda en
// null: eso lo volvería de circuito sin revisión.
export function nextPrimaryLeague(
  current: string | null,
  remaining: string[],
): { league_id: string | null } | { blocked: true } {
  if (current === null || remaining.includes(current)) return { league_id: current };
  if (!remaining.length) return { blocked: true };
  return { league_id: remaining[0] };
}

// Una liga interna la controla la tienda: un torneo cuenta para ella desde que se sube,
// aunque el circuito siga revisándolo. Deja de contar si se rechaza o se despublica.
// Las consultas filtran por estos estados y luego descartan los rechazados con countsForLeague.
export const LEAGUE_COUNTED_STATUSES = ["DRAFT", "APPROVED", "PUBLISHED"] as const;

export function countsForLeague(t: { status: string | null; rejection_reason: string | null }) {
  if (t.status === "DRAFT") return !t.rejection_reason;
  return t.status === "APPROVED" || t.status === "PUBLISHED";
}

// Hora de inicio de un torneo según el horario de la tienda (se guarda al subirlo, así un
// cambio de horario después no reescribe la historia). Circuito: el horario nacional de ese
// TCG y día (único por tienda). Solo liga: su horario propio de ese día, con el cambio puntual
// de esa fecha si lo hay; sin horario propio, el nacional. Si es ambiguo, null: mejor sin hora
// que con una equivocada.
export function scheduledStartTime(
  leagueId: string | null,
  nationalTime: string | null,
  leagueSlots: Array<{ start_time: string; override_time: string | null }>,
): string | null {
  if (!leagueId || leagueSlots.length === 0) return nationalTime;
  if (leagueSlots.length > 1) return null;
  return leagueSlots[0].override_time ?? leagueSlots[0].start_time;
}
