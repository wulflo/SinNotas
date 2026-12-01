---
name: estructure
description: Consultar el índice técnico de SinNotas (mapa de archivos, comandos Tauri, claves de almacenamiento, secciones del editor y rutas de vista a código); usar cuando se pregunte dónde está una función, un comando o una clave, o antes de tocar código para no duplicar o romper estructuras existentes.
---

# Estructure — índice técnico de SinNotas

Propósito: responder «¿dónde está?» sin leer todo el repo. **Revisa y reporta**; no cambies código salvo petición explícita.

El índice completo vive en `references/Estructure.md` (dentro de esta skill). Está reconstruido para
consultarse por sección o por símbolo, no de principio a fin: busca por símbolo, selector o comando.
**No contiene números de línea fijos**: las líneas se mueven con cada cambio; el dato estable es el símbolo.

## Cuándo usarla

- Antes de añadir un archivo, comando Tauri o clave de `localStorage`: comprobar que no existe ya.
- Al buscar dónde se implementa una vista, un ajuste, un atajo, un parser o una ruta Rust.
- Al actualizar documentación técnica tras un cambio visible (la guía de usuario es `guia-de-uso`; aquí van rutas y símbolos).

## Cómo consultarla

1. Leer solo la sección relevante de `references/Estructure.md` (índice al inicio, §18 para búsqueda rápida funcionalidad → código).
2. Confirmar en el código con `grep -RIn "<símbolo>" src src-tauri/src index.html`.
3. Si el cambio afecta a símbolos documentados, actualizar **esta** referencia en el mismo cambio.

## Reglas

- Los números de línea son orientativos en el código, pero **no** se copian al índice: buscar por símbolo.
- Las guías de usuario (`docs/GUIA-DE-USO.md`, `docs/USER-GUIDE.md`) no deben duplicar este índice técnico.
- Esta skill es la fuente técnica única; **no** recrear `docs/Estructure.md`.
- Si un símbolo o ruta del índice dejó de existir, corregirlo en el mismo cambio y registrar la corrección en la checklist de la fase.
- Al cerrar un cambio de código, ejecutar `node scripts/check-doc-drift.mjs`: reporta referencias rotas y símbolos nuevos sin documentar. El procedimiento completo está en `mantenimiento-skills/references/SINCRONIZACION.md`.

## Nombres canónicos de superficie

**Desktop** = editor completo (`src/desktop.ts`). **Mobile** = repaso compacto (`src/mobile/review-app.ts`).
No usar «review», «APK» ni «flashcards» como sinónimos en documentación nueva; ver §0.3 del índice.

## Referencias rápidas

| Qué | Dónde |
| :--- | :--- |
| Índice completo | `references/Estructure.md` (secciones §0–§19) |
| Mapa de vistas y ajustes | `index.html`, `src/desktop.ts` |
| Backend y comandos | `src-tauri/src/lib.rs`, `src-tauri/src/metadata_cache.rs`, `src-tauri/src/repetition_index.rs` |
| Imagen remota segura | `src/editor/url-safety.ts` (`sanitizeRemoteImageUrl`, predicado NAT64/multicast), `src/tauri/commands.ts` (`fetchRemoteImageCmd`), `src-tauri/src/remote_image.rs` (`fetch_remote_image`) |
| Matriz de tests de flashcards | `src/views/flashcard-test-matrix.ts` + `src/views/flashcard-image-layout.test.ts` (3 tipos × Desktop/Mobile) |
| Editor de nota Mobile (F6.2) | `src/mobile/review-app.ts` → `openPageEditor`, `renderNoteBlock`, `renderNoteBlockTree`, `renderMobileJournalCalendar`; ver índice §14 y §18 |
| Sincronización índice/skills ↔ código | `node scripts/check-doc-drift.mjs` y `mantenimiento-skills/references/SINCRONIZACION.md` |
| Benchmark en vivo | `docs/BENCHMARK-FLASHCARDS-2026-11-29.md` |
| Trazación de fases | `docs/CHECKLIST-CONSOLIDADO.md`, `docs/CHECKLIST-RECOLECCION-DUE.md` |
