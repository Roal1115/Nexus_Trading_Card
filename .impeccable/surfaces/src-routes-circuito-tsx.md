---
version: 1
slug: "src-routes-circuito-tsx"
primary_target: "src/routes/circuito.tsx"
related_targets: []
---

## Surface

Ruta `/circuito`, modo Persuade dentro del mundo establecido (DESIGN.md, "La Tabla Oficial"). Visitante sin cuenta, casi siempre en celular; a veces un dueño de tienda con el link. Acción única: "Ver el ranking" (cian). Secundaria neutra: "Crear cuenta", solo sin sesión. Las tiendas entran por invitación: sin CTA de registro de tienda. Todo dato sale de docs/reglas-de-negocio.md; los números de ejemplo se etiquetan como ejemplo.

## Direction contract

THESIS: Explica el ranking enseñándolo funcionar: una tabla de torneo de ejemplo calculada con la fórmula real (match points ÷ los del 1.er lugar × 100) y una semana con el tope de 2. Rechaza el hero con tres tarjetas de ícono.

OWN-WORLD: Nexus tal cual: night-navy, superficies card-navy planas con divide-border, Space Grotesk en títulos, JetBrains Mono tabular en cada cifra, colores de podio en los lugares 1 a 3 y cian solo en "Ver el ranking". Sin gradientes, glows, kickers ni tarjetas anidadas.

STORY: El visitante entiende que juega en una tienda, la tienda sube el resultado y al publicarse suma puntos normalizados a 100, que cuentan sus 2 mejores torneos por semana y que el ranking lleva a Subregional, Ciudad y Nacional. Cree que es justo y oficial. Hace: Ver el ranking o crear cuenta.

FIRST VIEWPORT: main @container max-w-5xl. En dos columnas desde @3xl: a la izquierda h1 de 40px, una frase y "Ver el ranking" (cian) más "Crear cuenta" (outline); a la derecha la tabla de ejemplo de 4 filas (lugar, jugador, match points, puntos). En celular, el h1 y el CTA caben arriba y la tabla empieza debajo.

FORM: una columna de secciones separadas por línea, con dos tablas de ejemplo como prueba. Movimiento: la tabla del hero cuenta sus puntos al cargar y la semana tacha lo que no cuenta y baja la suma a 200 al verse; con movimiento reducido, estado final directo. seed: none (pinned) mundo fijado por DESIGN.md ("La Tabla Oficial"); apertura fijada por el brief aprobado por el usuario el 2026-12-05: "Apertura: El ranking oficial de One Piece en México, una línea de qué es y el CTA Ver el ranking" con la tabla de ejemplo calculada a la derecha.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
