import { Link, useRouterState } from "@tanstack/react-router";
import { Trophy } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useNexusRole } from "@/hooks/use-nexus-role";
import { useTCG } from "@/context/tcg.context";
import { nexus } from "@/integrations/nexus/client";
import { ProfileDrawer } from "@/components/layout/ProfileDrawer";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { BTN_OUTLINE, BTN_PRIMARY, FOCUS_RING } from "@/components/stores/store-ui";

const GUEST_LINKS = [
  { to: "/", label: "Ranking" },
  { to: "/calendar", label: "Calendario" },
  { to: "/playoffs", label: "Playoffs" },
  { to: "/meta", label: "Meta" },
  { to: "/stores", label: "Tiendas" },
  // Desde lg: entre md y lg no cabe; ahí se llega por el enlace bajo el título del ranking.
  { to: "/circuito", label: "Cómo funciona", wideOnly: true },
  { to: "/faq", label: "FAQ" },
];

export function AppHeader() {
  const { player, loading, probablyAuthed } = useNexusRole();
  const { setTcgs } = useTCG();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isAuthPage = ["/login", "/signup", "/check-inbox", "/reset-password"].includes(pathname);

  const isStaffRoute =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/organizer") ||
    pathname.startsWith("/tcg-manager");

  useEffect(() => {
    nexus
      .from("games")
      .select("id, name, slug")
      .eq("is_active", true)
      // Temporada 1: solo One Piece. Calendario y Meta siguen a este juego.
      .eq("slug", "one-piece")
      .order("name")
      .then(({ data }) => {
        if (data?.length) setTcgs(data as { id: string; name: string; slug: string }[]);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isStaffRoute) return null;

  return (
    <>
      {/* En lg+ el jugador logueado navega por el sidebar: el header desaparece completo.
          Se decide con probablyAuthed (no con `player`) para no mostrar el header de invitado
          en desktop una fracción de segundo antes de que el sidebar aparezca. */}
      <header
        className={`sticky top-0 z-40 border-b border-border bg-card ${
          probablyAuthed ? "md:hidden" : ""
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          {/* LEFT — Logo y, sin sesión, las secciones públicas */}
          {/* Nada aquí parte línea: entre md y xl se compactan márgenes y se oculta el
              nombre (md–lg) para que todo quepa en una fila. */}
          <div className="flex items-center gap-3 xl:gap-6">
            <Link
              to="/"
              className="flex items-center gap-2 whitespace-nowrap font-display text-lg font-bold tracking-tight"
            >
              {/* Marca en blanco, igual que el sidebar: el cian queda para la acción principal. */}
              <span className="inline-flex h-7 w-7 items-center justify-center text-foreground">
                <Trophy size={16} />
              </span>
              <span className="hidden text-foreground sm:inline md:hidden lg:inline">
                Trading Card Nexus
              </span>
            </Link>
            {!probablyAuthed && (
              <nav aria-label="Secciones" className="hidden items-center gap-1 md:flex">
                {GUEST_LINKS.map((l) => (
                  <Link
                    key={l.to}
                    to={l.to}
                    activeOptions={{ exact: l.to === "/", includeSearch: false }}
                    activeProps={{ className: "text-primary" }}
                    inactiveProps={{ className: "text-gray-400" }}
                    className={`relative isolate whitespace-nowrap rounded-md px-2 py-1.5 text-sm font-medium transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary xl:px-3 ${
                      l.wideOnly ? "hidden lg:block" : ""
                    }`}
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          // Mismo pill que el sidebar: se desliza entre secciones.
                          <motion.span
                            aria-hidden
                            layoutId="guest-header-pill"
                            transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
                            className="absolute inset-0 -z-10 rounded-md bg-primary/15"
                          />
                        )}
                        {l.label}
                      </>
                    )}
                  </Link>
                ))}
              </nav>
            )}
          </div>

          {/* RIGHT — Avatar / Login */}
          <div className="flex items-center justify-end gap-2">
            {!loading && player ? (
              <>
                <NotificationBell />
                <AvatarButton player={player} onClick={() => setDrawerOpen(true)} />
              </>
            ) : !loading && !probablyAuthed ? (
              <>
                {pathname !== "/login" && (
                  <Link
                    to="/login"
                    className={`hidden min-h-9 items-center whitespace-nowrap rounded-md px-2 text-sm font-medium text-foreground-secondary transition hover:text-foreground sm:inline-flex ${FOCUS_RING}`}
                  >
                    Iniciar sesión
                  </Link>
                )}
                {pathname !== "/signup" && (
                  // En las pantallas de acceso el cian es del formulario, y en /circuito de
                  // "Ver el ranking"; ahí este botón va neutro.
                  <Link
                    to="/signup"
                    className={`${isAuthPage || pathname === "/circuito" ? BTN_OUTLINE : BTN_PRIMARY} whitespace-nowrap`}
                  >
                    Crear cuenta
                  </Link>
                )}
              </>
            ) : null}
          </div>
        </div>
      </header>

      {player && (
        <ProfileDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          player={player as any}
        />
      )}
    </>
  );
}

function AvatarButton({
  player,
  onClick,
}: {
  player: {
    id: string;
    geek_tag: string;
    avatar_url?: string | null;
    role: string;
  };
  onClick: () => void;
}) {
  const initials = player.geek_tag?.slice(0, 2).toUpperCase() ?? "GA";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Abrir menú de perfil"
      className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-border bg-card transition hover:border-primary/40"
    >
      {player.avatar_url ? (
        <img src={player.avatar_url} alt={player.geek_tag} className="h-full w-full object-cover" />
      ) : (
        <span className="text-xs font-bold text-primary">{initials}</span>
      )}
    </button>
  );
}
