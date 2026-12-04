# Changelog

All notable changes to SinNotas will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/2.0.0.html).

## [Unreleased]

### Acta de decisiones — repasos sin JSON, Pomodoro compartido y Mobile con sidebar

Decisiones congeladas para la implementación (F0.7). No describen código ya
existente: sustituyen al historial `SINNOTAS-REVIEW-LOG:v1` y al experimento
`C1`/`R2` descartado.

- **D1 · Sin retrocompatibilidad.** No se migran ni se respaldan los formatos
  viejos (`C1`/`R2`, bloques `SINNOTAS-REVIEW-LOG`, JSON de repasos). Los
  bloques viejos se eliminan; no se leen eventos antiguos.
- **D2 · Estadísticas sin identidad de tarjeta.** Solo contadores numéricos por
  fecha, hora y dispositivo; sin `cardId`, `pageId` ni texto.
- **D3 · Ring global de 100.** Un único archivo de deshacer/rehacer con un
  máximo de 100 registros; al añadir el 101 se descarta el más antiguo.
- **D4 · Borrar FSRS no borra estadísticas.** El reset FSRS solo purga las
  entradas de ese `cardId` del ring; el historial numérico no se rebobina.
- **D5 · Borrar historial sí borra estadísticas y ring** por ámbito
  (`all`/`previous`/`current`), de forma destructiva y sin backup.
- **D6 · Nada de JSON para repasos ni Pomodoro.** Archivos de texto plano con
  líneas delimitadas y escritura atómica.
- **D7 · Mobile con sidebar lateral real.** Sin `role="dialog"` permanente ni
  scrim a pantalla completa; navegación lateral persistente/colapsable.
- **D8 · Se purga el “átomo de progreso”.** Fuera puntos, fórmulas, moléculas,
  SVG, CSS, i18n, recompensa por tarea y tests asociados.
- **D9 · Pomodoro compartido Desktop ↔ Mobile.** Un archivo de estado pequeño y
  contadores anónimos; la barra de Mobile refleja el estado compartido.
- **D10 · Markdown sigue siendo la fuente de verdad** de tarjetas y FSRS. Los
  almacenes nuevos solo guardan estadísticas y ring; nunca texto de tarjeta.

## [0.7.1] - 2026-12-04

### Correcciones

- **Asset semilla**: `SEED_IMAGE_URL` compartido (`src/services/seed-image.ts`)
  e `installSeedImage`; la tarjeta de oclusión de la nota semilla ya no da 404
  en builds Desktop/Tauri empaquetados. Test de regresión y comprobación
  post-build en CI.
- **Nota de bienvenida**: enumera las nueve vistas y hay test que lo protege.
- **Lector PDF**: todos los estados de `PdfReaderView.setStatus()` pasan por
  `translate()`; claves es/en/zh y test estático que prohíbe literales crudos.

### Pomodoro: guardar el foco solo al completar la etapa

- Nueva preferencia `sinnotas-pomodoro-focus-save-mode` (`on-complete` por
  defecto, `continuous` heredado), con control en Ajustes › Enfoque › Pomodoro
  y en el Pomodoro de Mobile; traducciones es/en/zh.
- En `on-complete`, pausar/saltar/reiniciar no escriben en la fuente mensual;
  completar una etapa registra segundos y sesión una sola vez, atribuidos al
  instante de terminación. `continuous` queda intacto.
- `FocusCommitTracker` compartido por Desktop y Mobile (`pomodoro.ts`). El foco
  parcial no se persiste si se cierra la app antes de completar (documentado en
  la ayuda del ajuste).
- Tests en `pomodoro.test.ts` y `pomodoro-web.test.ts`; no cambia el contrato
  mensual ni `parseFocusStats`/`serializeFocusStats`. Guías ES/EN actualizadas.

### Verificación

- `npm test` 1027/1027; `npx tsc --noEmit`; `npm run build`;
  `VITE_APP_MODE=flashcards npm run build`; `node scripts/check-doc-drift.mjs`
  sin desvío; `git diff --check`. Revisado en web Desktop y Mobile; pendiente
  la comprobación nativa en Tauri.

## [0.7.0] - 2026-12-02

### Arquitectura completa de historial FSRS en Markdown

- **Fuente de verdad**: Markdown con bloque `SINNOTAS-REVIEW-LOG:v1` machine-owned
- **Caché derivada**: `.sinnotas/progress/reviews-index.bin` (schema v1, reconstruible)
- **Legado**: `reviews.json` queda como backup opcional, no fuente crítica
- **Sin partición por dispositivo**: `deviceId` autoría y filtro undo/redo, no división de índice

### Fases 1-10 completadas

- Fase 1: Formato `SINNOTAS-REVIEW-LOG:v1` y validador `isReviewLogEvent()`
- Fase 2: Parser/serializer seguro (BOM/CRLF, líneas inválidas, dedupe)
- Fase 3: Ocultación en renderizados Desktop/Mobile/Flashcards
- Fase 4: Migración JSON→Markdown (`convertLegacyReviewEvent`, `buildReviewLogMigration`)
- Fase 5: Índice derivado `.bin` con schema v1 independiente
- Fase 6: `ReviewProgressStore` lee/escribe desde Markdown
- Fase 7: Heatmap/quipu/analytics con origen derivado
- Fase 8: Mantenimiento "Borrar historial" en Ajustes
- Fase 9: Documentación e índice técnico actualizados
- Fase 10: 16 verificaciones técnicas ✅ (tests, tsc, clippy, build, drift)

### Verificación técnica

- `npx tsc --noEmit` ✅ (sin errores)
- `npm test` ✅ **940 tests / 112 files**
- `cargo test --lib --locked` ✅ **140 passed, 1 ignored**
- `cargo clippy -- -D warnings` ✅ (sin warnings)
- `npm run build` ✅ (build production exitoso)
- `node scripts/check-doc-drift.mjs` ✅ (sin drift)
- `git diff --check` ✅ (sin errores de formato)
