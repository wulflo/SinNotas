# Changelog

All notable changes to SinNotas will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/2.0.0.html).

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
