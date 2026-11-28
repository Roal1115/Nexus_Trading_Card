import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { PlayerStaffView } from "@/components/panel/players";
import { getOrganizerPlayerDetail } from "@/lib/nexus-organizer.functions";

export const Route = createFileRoute("/organizer/players_/$playerId")({
  // ?liga= llega desde la lista: el detalle usa el mismo alcance (circuito o esa liga).
  validateSearch: (s: Record<string, unknown>): { liga?: string } => ({
    liga: typeof s.liga === "string" ? s.liga : undefined,
  }),
  head: () => ({ meta: [{ title: "Jugador — Nexus" }] }),
  component: OrganizerPlayerDetailPage,
});

function OrganizerPlayerDetailPage() {
  const { playerId } = Route.useParams();
  const { liga } = Route.useSearch();
  const fetchDetail = useServerFn(getOrganizerPlayerDetail);
  return (
    <PlayerStaffView
      load={() => fetchDetail({ data: { player_id: playerId, league_id: liga ?? null } })}
      reloadKey={`${playerId}-${liga ?? ""}`}
      backTo="/organizer/players"
      tournamentTo="/organizer/tournaments/$id"
      subtitle="Lo que ha jugado en tu tienda"
    />
  );
}
