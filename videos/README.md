# Videos demo del panel del organizador

Videos de venta, uno por función: 9 verticales (9:16) en `videos/<video>/` y 9 de escritorio (16:9) en `videos/escritorio/<video>/`. Cada carpeta es un proyecto HyperFrames con sus capturas reales del sandbox en `assets/shots/`.

En git solo va la fuente. Los renders (`renders/`), la música (`assets/bgm/`) y las cachés quedan locales (ver `.gitignore`).

Para volver a renderizar en otra máquina:

1. Pon la pista de música en `assets/bgm/track.wav` de cada video (catálogo de HeyGen, 128 BPM; se baja con el CLI `heygen` y la sesión de `npx hyperframes auth login`).
2. Desde la carpeta del video: `npm run check` y `npm run render`.

Las capturas salen de la tienda demo del sandbox: `npx tsx scripts/seed-demo-store.mts` la deja igual que en los videos.
