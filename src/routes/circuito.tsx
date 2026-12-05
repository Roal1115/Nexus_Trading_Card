import { createFileRoute, Link } from "@tanstack/react-router";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useReducedMotion } from "framer-motion";
import { useNexusRole } from "@/hooks/use-nexus-role";
import { PODIUM_TEXT, useCountUp } from "@/components/ranking/RankingBand";
import { BTN_OUTLINE, BTN_PRIMARY, SURFACE } from "@/components/stores/store-ui";

export const Route = createFileRoute("/circuito")({
  head: () => ({
    meta: [
      { title: "Cómo funciona el circuito — Nexus" },
      {
        name: "description",
        content:
          "Qué es el ranking oficial de One Piece en México, cómo se ganan los puntos y qué ganan jugadores y tiendas.",
      },
    ],
  }),
  component: CircuitoPage,
});

// ponytail: fecha fija del FAQ; la línea se oculta sola cuando la temporada ya empezó.
// Si Admin mueve el inicio en /admin/seasons, hay que cambiarla aquí también.
const SEASON_START = new Date("2027-01-03T00:00:00-06:00");

// Ejemplo de 5 rondas con un ganador 4-1: aun así se lleva 100, porque se divide entre
// los match points del 1.er lugar (docs/reglas-de-negocio.md §6), no entre el máximo.
const EXAMPLE = [
  { tag: "Jugador A", mp: 12 },
  { tag: "Jugador B", mp: 10 },
  { tag: "Jugador C", mp: 9 },
  { tag: "Jugador D", mp: 6 },
];
const FIRST_MP = EXAMPLE[0].mp;

// El ejemplo oficial de docs/reglas-de-negocio.md §6: 4 torneos en una semana.
const WEEK = [
  { where: "Monterrey Norte", pts: 100, counts: true },
  { where: "Monterrey Norte", pts: 80, counts: false },
  { where: "Monterrey Sur", pts: 100, counts: true },
  { where: "Monterrey Sur", pts: 60, counts: false },
];
const WEEK_ALL = WEEK.reduce((n, t) => n + t.pts, 0);
const WEEK_COUNTED = WEEK.filter((t) => t.counts).reduce((n, t) => n + t.pts, 0);

const STEPS = [
  {
    title: "Juegas en una tienda del circuito",
    desc: "Cualquier tienda participante, en tu ciudad o en otra.",
  },
  {
    title: "La tienda sube el resultado",
    desc: "Con tu Bandai ID: si aún no tienes cuenta, tu historial te espera.",
  },
  {
    title: "Se revisa y se publica",
    desc: "Cada torneo se revisa antes de que cuente para el ranking.",
  },
];

const PATH = [
  {
    title: "Playoff Subregional",
    out: 4,
    outLabel: "pasan",
    from: "2 por mes (10) y 6 por puntos",
  },
  {
    title: "Playoff de Ciudad",
    out: 4,
    outLabel: "pasan",
    from: "4 de cada una de las 4 subregiones",
  },
  {
    title: "Torneo Nacional, Monterrey",
    out: 1,
    outLabel: "campeón",
    from: "4 de cada ciudad y 4 de la Región Extendida",
  },
];

const PLAYER_GAINS = [
  {
    title: "Tus torneos ya están aquí",
    desc: "Las tiendas suben los resultados con tu Bandai ID. Regístrate con el mismo y tu historial es tuyo.",
  },
  {
    title: "Tu lugar y tu camino al Nacional",
    desc: "Tabla de tu zona, tabla de la temporada y playoffs, con resultados revisados antes de publicarse.",
  },
  {
    title: "Tus partidas y el meta de tu zona",
    desc: "Registra cada ronda, mira con qué leader le ganas a cada rival y qué se juega cerca de ti.",
  },
];

const STORE_GAINS = [
  {
    title: "Tus torneos cuentan a nivel nacional",
    desc: "Subes el archivo del torneo y, al publicarse, tus jugadores suman puntos en el ranking oficial.",
  },
  {
    title: "Te encuentran en el directorio y el calendario",
    desc: "Tu ficha con dirección, horarios y redes, y tus torneos en el calendario del circuito.",
  },
  {
    title: "Un panel para tu tienda",
    desc: "Historial de torneos, estadísticas de asistencia, tus jugadores y ligas internas propias.",
  },
];

const H2 = "text-2xl font-bold text-foreground";
const H3 = "text-xl font-semibold text-foreground";
const TH = "px-3 py-2 @lg:px-4 text-xs font-semibold text-foreground-subtle";
const TD = "px-3 py-3 @lg:px-4";
const EASE = "ease-[cubic-bezier(0.16,1,0.3,1)]";

/** "final" es el estado del HTML (sin JS o con movimiento reducido se queda así);
 *  "armed" pone el estado inicial y "play" corre la animación una sola vez. */
type Phase = "final" | "armed" | "play";

const noop = () => () => {};

/** Arma la animación antes de pintar y la corre cuando `ref` entra en pantalla (o de inmediato).
 *  En la carga directa (hidratación), lo que ya está en pantalla se queda en "final": el
 *  visitante ya vio las cifras reales y no se las borramos. */
function usePhase(onView: boolean) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const [phase, setPhase] = useState<Phase>("final");
  // false solo en el render de hidratación; en una navegación del cliente es true.
  const onClient = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const [clientMount] = useState(onClient);
  useLayoutEffect(() => {
    const el = ref.current;
    if (reduced) return;
    if (!clientMount && el && el.getBoundingClientRect().top < innerHeight) return;
    setPhase("armed");
    if (!onView || !el) {
      const raf = requestAnimationFrame(() => requestAnimationFrame(() => setPhase("play")));
      return () => cancelAnimationFrame(raf);
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setPhase("play");
          io.disconnect();
        }
      },
      // Corre cuando el borde superior cruza la mitad de la pantalla: siempre alcanzable,
      // sin importar el alto del ejemplo ni de la pantalla.
      { threshold: 0, rootMargin: "0px 0px -50% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduced, onView, clientMount]);
  return { ref, phase };
}

function ExampleRow({
  row,
  index,
  phase,
}: {
  row: (typeof EXAMPLE)[number];
  index: number;
  phase: Phase;
}) {
  const pts = Math.round((row.mp / FIRST_MP) * 100);
  const shown = useCountUp(phase === "armed" ? 0 : pts, false, phase === "play", 80 + index * 140);
  return (
    <tr>
      <td
        className={`${TD} font-mono-stat font-bold tabular-nums ${PODIUM_TEXT[index] ?? "text-foreground-secondary"}`}
      >
        {index + 1}
      </td>
      <td className={`${TD} text-foreground`}>{row.tag}</td>
      <td className={`${TD} text-right font-mono-stat tabular-nums text-foreground-secondary`}>
        {row.mp}
      </td>
      <td
        className={`${TD} text-right font-mono-stat text-base font-bold tabular-nums text-foreground`}
      >
        {shown}
      </td>
    </tr>
  );
}

function ExampleTable() {
  const { ref, phase } = usePhase(false);
  return (
    <figure ref={ref} className={`${SURFACE} overflow-hidden`}>
      <figcaption className="border-b border-border px-4 py-3">
        <p className="font-semibold text-foreground">Ejemplo: un torneo de 5 rondas</p>
        <p className="mt-0.5 text-sm text-foreground-secondary">
          Puntos = tus match points ÷ los del 1.er lugar × 100
        </p>
      </figcaption>
      <table className="w-full whitespace-nowrap text-sm">
        <thead>
          <tr className="border-b border-border text-left">
            <th className={TH}>LUGAR</th>
            <th className={TH}>JUGADOR</th>
            <th className={`${TH} text-right`}>MATCH PTS</th>
            <th className={`${TH} text-right`}>PUNTOS</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {EXAMPLE.map((r, i) => (
            <ExampleRow key={r.tag} row={r} index={i} phase={phase} />
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function WeekExample() {
  const { ref, phase } = usePhase(true);
  // Armada: todo suma (340). Al verse, se tachan los que no cuentan y la suma baja a 200.
  const total = useCountUp(
    phase === "armed" ? WEEK_ALL : WEEK_COUNTED,
    false,
    phase === "play",
    550,
  );
  const struck = phase !== "armed";
  let dropped = 0;
  return (
    <figure ref={ref} className={`${SURFACE} overflow-hidden`}>
      <figcaption className="border-b border-border px-4 py-3 font-semibold text-foreground">
        Ejemplo: una semana con 4 torneos, en la tabla general
      </figcaption>
      <ul className="divide-y divide-border text-sm">
        {WEEK.map((t, i) => {
          const off = !t.counts && struck;
          const delay = t.counts ? 0 : 150 * dropped++;
          return (
            <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
              <span
                className={`transition-colors duration-300 ${off ? "text-foreground-subtle" : "text-foreground"}`}
                style={{ transitionDelay: `${delay}ms` }}
              >
                {t.where}
              </span>
              <span className="flex items-center gap-3">
                <span
                  className={`text-xs text-foreground-subtle transition-opacity duration-300 ${!t.counts && !struck ? "opacity-0" : "opacity-100"}`}
                  style={{ transitionDelay: `${delay}ms` }}
                >
                  {t.counts ? "Cuenta" : "No cuenta"}
                </span>
                <span
                  className={`w-10 text-right font-mono-stat font-bold tabular-nums transition-colors duration-300 ${off ? "text-foreground-subtle" : "text-foreground"}`}
                  style={{ transitionDelay: `${delay}ms` }}
                >
                  {/* La línea cubre solo las cifras, no el ancho de la columna. */}
                  <span className="relative inline-block">
                    {t.pts}
                    {!t.counts && (
                      <span
                        aria-hidden="true"
                        className={`absolute inset-x-0 top-1/2 h-px origin-left bg-current transition-transform duration-300 ${EASE} ${struck ? "scale-x-100" : "scale-x-0"}`}
                        style={{ transitionDelay: `${delay}ms` }}
                      />
                    )}
                  </span>
                </span>
              </span>
            </li>
          );
        })}
        <li className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="font-semibold text-foreground">Suma de la semana</span>
          <span className="font-mono-stat text-lg font-bold tabular-nums text-foreground">
            {total}
          </span>
        </li>
      </ul>
      <p className="border-t border-border px-4 py-3 text-sm text-foreground-secondary">
        En la tabla de cada subregión sí cuentan los cuatro: Norte 180, Sur 160.
      </p>
    </figure>
  );
}

function GainList({ items }: { items: { title: string; desc: string }[] }) {
  return (
    <ul className="mt-4 space-y-4">
      {items.map((g) => (
        <li key={g.title}>
          <p className="font-semibold text-foreground">{g.title}</p>
          <p className="mt-1 max-w-[60ch] text-sm text-foreground-secondary">{g.desc}</p>
        </li>
      ))}
    </ul>
  );
}

function CircuitoPage() {
  const { player, loading } = useNexusRole();
  const showSignup = !loading && !player;

  const actions = (
    <div className="mt-6 flex flex-wrap items-center gap-3">
      <Link to="/" className={`${BTN_PRIMARY} px-6`}>
        Ver el ranking
      </Link>
      {showSignup && (
        <Link to="/signup" className={BTN_OUTLINE}>
          Crear cuenta
        </Link>
      )}
    </div>
  );

  return (
    <main className="@container mx-auto max-w-5xl text-pretty px-4 pb-24 pt-8 sm:pt-12">
      <section className="grid items-center gap-8 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div>
          {/* Fijo a One Piece: hoy es el único juego del circuito (docs/reglas-de-negocio.md §7). */}
          <h1 className="text-balance text-4xl font-bold leading-tight text-foreground @3xl:text-[2.5rem]">
            {/* "en México" junto: en celular evita que "México" quede sola en la tercera línea. */}
            El ranking oficial de <span className="whitespace-nowrap">One Piece</span>{" "}
            <span className="whitespace-nowrap">en México</span>
          </h1>
          <p className="mt-4 max-w-[52ch] text-base text-foreground-secondary">
            Cada torneo que juegas en una tienda del circuito suma a una sola tabla nacional, y esa
            tabla decide quién llega al Nacional.
          </p>
          {actions}
          {new Date() < SEASON_START && (
            <p className="mt-4 text-sm text-foreground-secondary">
              La temporada 2027 empieza el domingo 3 de enero.
            </p>
          )}
        </div>
        <ExampleTable />
      </section>

      <section aria-labelledby="como-funciona" className="mt-16 border-t border-border pt-10">
        <h2 id="como-funciona" className={H2}>
          Cómo funciona
        </h2>
        <ol className="mt-6 grid gap-6 @2xl:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span
                aria-hidden="true"
                className="font-mono-stat text-lg font-bold text-foreground-subtle"
              >
                {i + 1}
              </span>
              <div>
                <p className="font-semibold text-foreground">{s.title}</p>
                <p className="mt-1 text-sm text-foreground-secondary">{s.desc}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-10 grid gap-8 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
          <div>
            <h3 className={H3}>Ganar vale 100, sin importar el tamaño</h3>
            <p className="mt-2 max-w-[60ch] text-sm text-foreground-secondary">
              Quien gana un torneo se lleva 100 puntos, sea de 8 o de 32 jugadores. Los demás
              reciben la parte proporcional de sus match points (victoria 3, empate 1, derrota 0)
              frente a los del ganador.
            </p>
            <h3 className={`${H3} mt-8`}>Cuentan tus 2 mejores por semana</h3>
            <p className="mt-2 max-w-[60ch] text-sm text-foreground-secondary">
              Puedes jugar todos los torneos que quieras, pero de lunes a domingo solo suman tus dos
              mejores resultados en cada tabla. Así gana quien juega mejor, no quien juega más.
            </p>
          </div>
          <WeekExample />
        </div>
      </section>

      <section aria-labelledby="camino" className="mt-16 border-t border-border pt-10">
        <h2 id="camino" className={H2}>
          El camino al Nacional
        </h2>
        <p className="mt-2 max-w-[60ch] text-sm text-foreground-secondary">
          Clasificas durante 5 meses y los playoffs se juegan en el sexto. Cada nivel se juega con
          16 jugadores. Para entrar necesitas haber jugado al menos un torneo en el 60% de las
          semanas (14 de 22).
        </p>
        <ol
          className={`${SURFACE} mt-6 grid divide-y divide-border @2xl:grid-cols-3 @2xl:divide-x @2xl:divide-y-0`}
        >
          {PATH.map((p) => (
            <li key={p.title} className="p-4 @2xl:p-6">
              <p className="font-semibold text-foreground">{p.title}</p>
              <p className="mt-1 text-sm text-foreground-secondary">Entran: {p.from}</p>
              <p className="mt-4 font-mono-stat text-4xl font-bold tabular-nums text-foreground">
                {p.out}
                <span className="ml-2 font-sans text-sm font-normal text-foreground-secondary">
                  {p.outLabel}
                </span>
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-16 grid gap-10 border-t border-border pt-10 @3xl:grid-cols-2">
        <div>
          <h2 className={H2}>Qué ganas tú</h2>
          <GainList items={PLAYER_GAINS} />
        </div>
        <div>
          <h2 className={H2}>Qué gana tu tienda</h2>
          <GainList items={STORE_GAINS} />
          <p className="mt-4 text-sm text-foreground-secondary">
            Por ahora, las tiendas se suman al circuito por invitación.
          </p>
        </div>
      </section>

      <section className="mt-16 border-t border-border pt-10">
        <h2 className={H2}>Mira cómo va la tabla hoy</h2>
        {actions}
      </section>
    </main>
  );
}
