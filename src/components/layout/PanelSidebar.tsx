import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { LogOut, PanelLeftClose, PanelLeftOpen, Trophy, X } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { nexus } from "@/integrations/nexus/client";
import { toast } from "sonner";
import { NotificationBadge } from "@/components/ui/NotificationBadge";
import { ConfirmLogout } from "@/components/layout/ConfirmLogout";

export type SidebarItem = {
  to: string;
  label: string;
  icon: React.ReactNode;
  exact?: boolean;
  external?: boolean;
  badge?: number;
};

export type SidebarSection = {
  title: string;
  items: SidebarItem[];
};

export function PanelSidebar({
  title,
  subtitle,
  items,
  sections,
  userLabel,
  mobileOpen = false,
  onMobileClose,
  collapsible = false,
  topSlot,
  action,
  userHref,
  userMeta,
}: {
  title: string;
  subtitle: string;
  items?: SidebarItem[];
  sections?: SidebarSection[];
  userLabel: string;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
  collapsible?: boolean;
  topSlot?: (collapsed: boolean) => React.ReactNode;
  /** Acción principal del panel (p. ej. Subir torneo), arriba del menú. */
  action?: { to: string; label: string; icon: React.ReactNode };
  /** Destino de la fila de identidad del pie (p. ej. el perfil público). */
  userHref?: string;
  /** Línea bajo el nombre (p. ej. "#62 · Temporada 2026"); por defecto, el rol. */
  userMeta?: string;
}) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [userCollapsed, setCollapsed] = useState(false);
  const [isTablet, setIsTablet] = useState(false);
  // En tablet la barra va con íconos y se abre encima del contenido, sin empujarlo.
  const [tabletOpen, setTabletOpen] = useState(false);
  const overlayOpen = isTablet && tabletOpen;
  const collapsed = isTablet ? !tabletOpen : userCollapsed;
  // Sigue flotando mientras se encoge: si vuelve antes al flujo, empuja el contenido.
  const [floating, setFloating] = useState(false);

  useEffect(() => {
    if (overlayOpen) {
      setFloating(true);
      return;
    }
    const timer = setTimeout(() => setFloating(false), 200);
    return () => clearTimeout(timer);
  }, [overlayOpen]);

  useEffect(() => {
    if (!overlayOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setTabletOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [overlayOpen]);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 768px) and (max-width: 1023.98px)");
    const update = () => setIsTablet(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  // localStorage solo en cliente (SSR-safe)
  useEffect(() => {
    if (collapsible) setCollapsed(localStorage.getItem("sidebar-collapsed") === "1");
  }, [collapsible]);

  const toggleCollapsed = () => {
    if (isTablet) {
      setTabletOpen((open) => !open);
      return;
    }
    setCollapsed((c) => {
      localStorage.setItem("sidebar-collapsed", c ? "0" : "1");
      return !c;
    });
  };

  const closeMobile = () => {
    setTabletOpen(false);
    onMobileClose?.();
  };

  const logout = async () => {
    closeMobile();
    await nexus.auth.signOut();
    toast.success("Sesión cerrada");
    navigate({ to: "/login" });
  };

  const renderItem = (item: SidebarItem) => {
    const active = item.exact
      ? pathname === item.to
      : pathname === item.to || pathname.startsWith(item.to + "/");
    const cls = `relative isolate flex min-h-11 items-center gap-2.5 overflow-hidden rounded-md px-3 py-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0 ${
      active ? "text-primary" : "text-foreground-secondary hover:bg-white/5 hover:text-foreground"
    }`;
    const title = collapsed ? item.label : undefined;
    const content = (
      <>
        {active && (
          // Un solo pill compartido: se desliza de un item al siguiente (layoutId).
          // reducedMotion="user" en __root.tsx lo vuelve un cambio instantáneo.
          <motion.span
            aria-hidden
            layoutId="panel-sidebar-pill"
            transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 -z-10 rounded-md bg-primary/15"
          />
        )}
        <span className="shrink-0">{item.icon}</span>
        <span
          className={`whitespace-nowrap transition-opacity duration-200 ${
            collapsed ? "w-0 opacity-0" : "flex-1 opacity-100"
          }`}
        >
          {item.label}
        </span>
        {!collapsed && (
          <span aria-hidden>
            <NotificationBadge count={item.badge ?? 0} />
          </span>
        )}
      </>
    );
    if (item.external) {
      return (
        <a key={item.to} href={item.to} className={cls} title={title} onClick={closeMobile}>
          {content}
        </a>
      );
    }
    return (
      <Link
        key={item.to}
        to={item.to}
        activeOptions={{ exact: !!item.exact, includeSearch: false }}
        aria-label={item.badge ? `${item.label}, ${item.badge} pendientes` : undefined}
        className={cls}
        title={title}
        onClick={closeMobile}
      >
        {content}
      </Link>
    );
  };

  const resolvedSections: SidebarSection[] = sections ?? (items ? [{ title, items }] : []);

  return (
    <>
      {/* Overlay en mobile */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={closeMobile}
          aria-hidden
        />
      )}

      {/* Espaciador: reserva el ancho del sidebar en el layout del padre
          SOLO mientras el <aside> está en position:fixed durante un
          scroll-lock de Radix (ver styles.css, body[data-scroll-locked]) —
          ahí el aside sale del flujo normal y sin esto su contenedor
          colapsaría (bug real, reportado por el usuario, medido con
          Playwright). Ancho 0 en cualquier otro momento — el propio
          <aside> (position:sticky fuera de un lock) ya reserva su espacio
          en el flujo normal, así que un espaciador con ancho fijo aquí
          duplicaría ese espacio. Esa duplicación es justo el segundo bug
          real que este comentario reemplaza: en un padre `flex` (paneles
          de staff, a diferencia del padre `block` de PlayerSidebar) los
          dos hermanos se acomodaban lado a lado en vez de superponerse,
          empujando el sidebar completo ~256px a la derecha — el ancho de
          un espaciador width:0 nunca puede duplicar nada, sin importar si
          el padre es flex o block. Ver .panel-sidebar-spacer en
          styles.css. */}
      <div
        aria-hidden
        className="panel-sidebar-spacer hidden md:block shrink-0"
        style={{ "--panel-sidebar-w": collapsed ? "4.5rem" : "16rem" } as React.CSSProperties}
      />

      {overlayOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60"
          onClick={() => setTabletOpen(false)}
          aria-hidden
        />
      )}
      {/* La barra flotante sale del flujo: esto conserva el ancho compacto. */}
      {(floating || overlayOpen) && <div aria-hidden className="w-[4.5rem] shrink-0" />}

      <aside
        className={`panel-sidebar fixed inset-y-0 left-0 z-50 flex bg-card ${collapsed ? "w-[4.5rem]" : "w-64"} shrink-0 flex-col rounded-none border-r border-border p-4 pb-[calc(4.5rem+env(safe-area-inset-bottom))] transition-[width,transform] duration-200 ease-in-out ${floating || overlayOpen ? "md:fixed md:z-50" : "md:sticky md:top-0 md:z-auto"} md:translate-x-0 md:pb-4 ${
          mobileOpen ? "translate-x-0" : "invisible -translate-x-full md:visible md:translate-x-0"
        }`}
        style={{ height: "100dvh" }}
      >
        {/* Botón cerrar en mobile */}
        <button
          onClick={closeMobile}
          className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-md text-foreground-subtle transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:hidden"
          aria-label="Cerrar menú"
        >
          <X size={20} />
        </button>

        <Link
          to="/"
          className="mb-6 flex h-9 items-center gap-2 overflow-hidden px-2"
          onClick={closeMobile}
        >
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center text-foreground">
            <Trophy size={16} />
          </span>
          <div
            className={`whitespace-nowrap transition-opacity duration-200 ${
              collapsed ? "w-0 opacity-0" : "opacity-100"
            }`}
          >
            <div className="text-sm font-bold text-foreground">Nexus</div>
            <div className="text-xs text-foreground-subtle">{subtitle}</div>
          </div>
        </Link>

        {topSlot?.(collapsed)}

        {action && (
          <Link
            to={action.to}
            onClick={closeMobile}
            title={collapsed ? action.label : undefined}
            className="mb-4 flex min-h-11 items-center justify-center gap-2 overflow-hidden rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-black md:min-h-0"
          >
            <span className="shrink-0" aria-hidden>
              {action.icon}
            </span>
            {!collapsed && <span className="whitespace-nowrap">{action.label}</span>}
          </Link>
        )}

        <nav
          aria-label={`Menú: ${title}`}
          className="flex flex-col gap-4 flex-1 overflow-y-auto min-h-0 py-1"
        >
          {resolvedSections.map((sec) => (
            <div key={sec.title}>
              <div
                className={`mb-1.5 overflow-hidden whitespace-nowrap px-3 text-xs font-medium text-foreground-subtle transition-opacity duration-200 ${
                  collapsed ? "opacity-0" : "opacity-100"
                }`}
              >
                {sec.title}
              </div>
              <div className="flex flex-col gap-1">{sec.items.map(renderItem)}</div>
            </div>
          ))}
        </nav>

        <div className="mt-2 flex-shrink-0 space-y-1 border-t border-border pt-3">
          {/* Identidad: quién eres y dónde vas en el circuito, en vez de un
              rótulo "Sesión" genérico. Lleva a tu perfil cuando hay destino. */}
          {userLabel &&
            (() => {
              const body = (
                <>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-foreground">
                    {userLabel.slice(0, 2).toUpperCase()}
                  </span>
                  <span
                    className={`min-w-0 transition-opacity duration-200 ${
                      collapsed ? "w-0 opacity-0" : "flex-1 opacity-100"
                    }`}
                  >
                    <span className="block truncate text-sm font-medium text-foreground">
                      {userLabel}
                    </span>
                    <span className="block truncate text-xs text-foreground-subtle">
                      {userMeta ?? subtitle}
                    </span>
                  </span>
                </>
              );
              const rowCls =
                "flex min-h-11 w-full items-center gap-2.5 overflow-hidden rounded-md px-2 py-1.5 text-left md:min-h-0";
              return userHref ? (
                <Link
                  to={userHref}
                  onClick={closeMobile}
                  title={collapsed ? `${userLabel} · Ver perfil` : undefined}
                  aria-label={`${userLabel}${userMeta ? `, ${userMeta}` : ""}. Ver perfil`}
                  className={`${rowCls} transition hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
                >
                  {body}
                </Link>
              ) : (
                <div className={rowCls}>{body}</div>
              );
            })()}
          {collapsible && (
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expandir menú" : "Colapsar menú"}
              title={collapsed ? "Expandir menú" : undefined}
              className="hidden min-h-9 w-full items-center gap-2.5 overflow-hidden rounded-md px-3 text-sm text-foreground-secondary transition hover:bg-white/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:flex"
            >
              <span className="shrink-0">
                {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
              </span>
              <span
                className={`whitespace-nowrap transition-opacity duration-200 ${
                  collapsed ? "w-0 opacity-0" : "opacity-100"
                }`}
              >
                Colapsar menú
              </span>
            </button>
          )}
          <ConfirmLogout
            onConfirm={logout}
            trigger={
              <button
                type="button"
                title={collapsed ? "Cerrar sesión" : undefined}
                className="flex min-h-11 w-full items-center gap-2.5 overflow-hidden rounded-md px-3 py-2 text-sm text-foreground-secondary transition hover:bg-white/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0"
              >
                <span className="shrink-0">
                  <LogOut size={16} />
                </span>
                <span
                  className={`whitespace-nowrap transition-opacity duration-200 ${
                    collapsed ? "w-0 opacity-0" : "opacity-100"
                  }`}
                >
                  Cerrar sesión
                </span>
              </button>
            }
          />
        </div>
      </aside>
    </>
  );
}
