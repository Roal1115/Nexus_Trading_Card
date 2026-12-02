// Cámara, toques y subtítulos de la serie. Coordenadas en píxeles de la captura (1170 x 2532).
// La ventana tiene la proporción del celular: FULL muestra la pantalla completa y cada escena
// se acerca poco (ZOOM = 1.15x, sin cortar los márgenes de la app) hacia su foco. La cámara nunca sale de la captura.
window.NX = (() => {
  const W = 600, H = 1298, WIN_X = 240, WIN_Y = 560, IMG_W = 1170, IMG_H = 2532;
  const E0 = W / IMG_W;
  const ZOOM = E0 * 1.15;
  const FULL = { e: E0, cx: IMG_W / 2, cy: IMG_H / 2 };
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  // Encuadre real: el foco pedido, corrido lo necesario para no mostrar fondo.
  const frame = (s) => ({
    e: s.e,
    cx: clamp(s.cx, W / 2 / s.e, IMG_W - W / 2 / s.e),
    cy: clamp(s.cy, H / 2 / s.e, IMG_H - H / 2 / s.e),
  });
  const cam = (s) => {
    const f = frame(s);
    return { x: W / 2 - f.cx * f.e, y: H / 2 - f.cy * f.e, scale: f.e };
  };
  const set = (tl, img, s, t = 0) => tl.set(img, cam(s), t);
  const move = (tl, img, s, t, d = 2) => tl.to(img, { ...cam(s), duration: d, ease: "power2.inOut" }, t);
  // s = encuadre de la cámara en el momento del toque.
  const tap = (tl, ring, s, sx, sy, t) => {
    const f = frame(s);
    const x = WIN_X + W / 2 + (sx - f.cx) * f.e - 48;
    const y = WIN_Y + H / 2 + (sy - f.cy) * f.e - 48;
    tl.set(ring, { x, y }, t - 0.3);
    tl.fromTo(ring, { opacity: 0, scale: 1.6 }, { opacity: 1, scale: 1, duration: 0.25, ease: "power2.out" }, t - 0.3);
    tl.to(ring, { scale: 0.82, duration: 0.08, ease: "power1.in" }, t);
    tl.to(ring, { scale: 1.5, opacity: 0, duration: 0.3, ease: "power2.out" }, t + 0.08);
  };
  const caption = (tl, el, t) =>
    tl.fromTo(
      el.querySelectorAll(".w"),
      { opacity: 0, y: 28 },
      { opacity: 1, y: 0, duration: 0.35, ease: "power3.out", stagger: 0.05 },
      t,
    );
  const swap = (tl, from, to, t) => {
    tl.fromTo(to, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: "power1.out" }, t);
    tl.to(from, { opacity: 0, duration: 0.25, ease: "power1.out" }, t);
  };
  // Corte duro de un subtítulo: se apaga y queda oculto, para que nunca se quede pegado.
  const hide = (tl, el, t) => {
    tl.to(el, { opacity: 0, duration: 0.15, ease: "power2.in" }, t - 0.15);
    tl.set(el, { visibility: "hidden" }, t);
  };
  // Marco sobre un rectángulo de la captura (x0,y0)-(x1,y1), según el encuadre s.
  const mark = (tl, el, s, x0, y0, x1, y1, t) => {
    const f = frame(s), pad = 12;
    tl.set(el, {
      left: WIN_X + W / 2 + (x0 - f.cx) * f.e - pad,
      top: WIN_Y + H / 2 + (y0 - f.cy) * f.e - pad,
      width: (x1 - x0) * f.e + 2 * pad,
      height: (y1 - y0) * f.e + 2 * pad,
    }, 0);
    tl.fromTo(el, { opacity: 0, scale: 1.15 }, { opacity: 1, scale: 1, duration: 0.3, ease: "power3.out" }, t);
  };
  return { FULL, ZOOM, set, move, tap, caption, swap, hide, mark };
})();
