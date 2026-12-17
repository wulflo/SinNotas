---
name: vault-performance-guard
description: Auditar SinNotas antes de cerrar un cambio en bóvedas grandes, búsqueda, índices o flashcards para evitar lecturas masivas, código muerto y lotes sin acotar, y diseñar buscadores/listas con ventanas, paginación, epochs y límites; usar al revisar diffs de esas áreas, al añadir un buscador o lista grande, o al terminar una fase.
---

# Rendimiento y limpieza — guardia de bóveda grande

Propósito: que un cambio no congele la UI con bóvedas de miles de notas ni deje código muerto.
**Revisa y reporta**; no cambies código de aplicación salvo que te lo pidan explícitamente.
Los patrones de paginación, ventanas y epochs viven en
[`references/BUSQUEDA-INCREMENTAL.md`](references/BUSQUEDA-INCREMENTAL.md)
(fusión de la antigua skill `busqueda-incremental`).

## 1. Seguridad con bóvedas grandes

- **Nunca** leer toda la bóveda en el hilo principal (`readDir` recursivo + lectura completa de contenido) al arrancar ni al abrir una vista.
- Los listados, buscadores y extracción de flashcards deben usar:
  - carga diferida de la vista visible o del archivo activo (virtualización de listas),
  - índices incrementales y consultas paginadas/filtradas en Rust antes de cruzar el puente IPC al WebView.
  - Referencias del repo: `ContentSearchIndex.search(query, limit)` y `FlashcardLoader` (lotes adaptativos 16→64). Fase 3 ya acota el escaneo al mazo activo (`allowedTitles`/`allowedKey`, `cardCountsByPage`); no recortar `flashcardDeckPages()` contra conteos parciales.
  - **Fase 7 ya está implementada**: índice derivado en el directorio de datos de la app (antiguo `.sinnotas/repetition/cards-index.bin`), comando `query_repetition_cards`, render bajo demanda y explorador virtualizado. Markdown es la fuente de verdad; el índice se puede borrar y reconstruir. Ese índice es derivado y se reconstruye desde Markdown.
- Los *file watchers* deben tener `debounce` y actualizar solo la nota modificada (epochs de `VaultVersionView`), no reconstruir toda la bóveda.
- **Cachés acotadas:** ningún mapa que crezca sin límite; revisar los topes existentes (`MAX_LOADED_PAGES`, caché de páginas PDF).
- **Ingress de `PageData`:** todos pasan por `store/normalize-page.ts` → `normalizePage()`. En Tauri se llama con `{blockTypes:false}` porque Rust ya serializa los tipos canónicos: renormalizar el vault completo en cada arranque era trabajo innecesario. No reintroduzcas normalizaciones locales en `vault.ts`.
- **Async obsoleto:** las mutaciones que esperan IPC capturan un epoch y descartan su resultado con `store/epoch-guard.ts` → `isStaleMutation()`; un chunk descartado no debe tocar memoria ni UI.

## 2. Lotes y concurrencia

- Todo `Promise.all` sobre archivos de la bóveda debe estar **acotado por lotes**. Un `Promise.all` dentro de un `batchSize` (p. ej. `flashcard-maintenance.ts`, lotes de ≤40 páginas) **sí es correcto**; no marcarlo como problema.
- Si el cambio introduce un bucle que escribe una nota por ARCHIVO sin límite, proponer procesamiento por lotes o delegarlo a Rust.
- Comprobar que las tareas largas se pueden cancelar y que no actualizan la UI desde un chunk descartado (patrón `generation` de `FlashcardLoader`).

## 3. Código remanente y duplicado

Antes de dar por terminado un cambio, revisar (sin instalar herramientas nuevas):

```bash
npx tsc --noEmit
npm test
npm run build
cargo check --manifest-path src-tauri/Cargo.toml --lib
git diff --check
```

- `npx tsc --noEmit` detecta tipos e imports sin usar; no hace falta `knip`/`jscpd` (no están en `devDependencies` y requerirían red).
- `cargo clippy --locked -- -D warnings` y `cargo fmt -- --check` si se tocó Rust (en CI, Rust fijado a 1.100.0).
- Buscar comandos `#[tauri::command]` registrados en `invoke_handler` que ya no se llamen desde el frontend; y exportaciones TS que nadie importa tras el refactor. Revisar también los `invoke` directos que aún no usan `src/tauri/commands.ts` y los tests que quedaron huérfanos al borrar un helper (caso real: el antiguo `buildReviewHeatmap()` y sus tests desaparecieron; hoy los helpers son `buildReviewHeatmapYearFromStats()` y `buildReviewHeatmapQuipuFromMonths()` en `src/views/review-heatmap.ts`).
- Revisar que no queden estilos CSS huérfanos introducidos por el cambio (buscar la clase en `src/`, `index.html` y las hojas de estilo; hoy solo `style.css`, `mobile.css`, `pdf.css` y `bibliography.css`).

## 3.5 Contrato del índice derivado de flashcards (Fase 7)

- **Markdown es la fuente de verdad.** El índice es derivado, se puede borrar y reconstruir; nunca guarda el texto ni las propiedades FSRS como dueño del estado.
- El contrato vive en `src/views/flashcard-index-contract.ts` y su espejo Rust en `src-tauri/src/repetition_index.rs`. **Si cambia `CARD_INDEX_SCHEMA_VERSION` (TS) también debe cambiar `SCHEMA_VERSION` (Rust)**; un caché viejo se descarta y se reconstruye desde los `.md`.
- Caché en Tauri: `<app-data>/repetition/<huella-de-bóveda>/cards-index.bin` (bincode, escritura atómica, tope 256 MB, `MAX_ENTRIES`; antes vivía en `.sinnotas/repetition/cards-index.bin`). En Mobile/web: el mismo esquema en `localStorage` bajo `sinnotas-repetition-index-v1`. Cada dispositivo lee el suyo y ambos devuelven el mismo `CardIdWindow` (solo IDs + total) al frontend.
- **Escrituras del índice**: no se escribe el binario/localStorage en cada guardado. `save_page` usa `VaultCacheRuntime::index_fingerprint()` (hash de contenido de la caché, no mtimes) y compara las entradas de la nota; `FlashcardIndexStore.refreshPage()` hace lo mismo en web. Solo se persiste si cambió la huella o las entradas. No volver a usar mtimes ni `updatedAtMs` para la huella: generaban una escritura por pulsación.
- **Robustez del binario:** todas las mutaciones de `cards-index.bin` pasan por `REPETITION_INDEX_WRITE_LOCK` (`save_page` y el watcher hacen read-modify-write sobre el mismo temporal; se recupera de envenenamiento con `into_inner()`). Si el archivo no se puede leer (corrupto u otro esquema), se reconstruye completo desde la caché de metadatos (`rebuild_repetition_index_from_cache`); **nunca** guardar un índice parcial con la huella del vault entero, porque la comprobación de huella lo daría por bueno para siempre. La deserialización usa `.with_limit(bytes.len())` para que una longitud corrupta no intente reservar memoria. Si la reconstrucción supera los topes (`fits_limits()` = `MAX_ENTRIES` o `MAX_INDEX_BYTES`), `REPETITION_INDEX_OVERFLOW` desactiva el índice hasta reiniciar en vez de reconstruirlo en cada guardado.
- **Conteos por nota:** un escaneo filtrado por mazo solo reescribe sus notas; `FlashcardsManager` conserva los conteos del resto (antes se vaciaban y los mosaicos caían a 0). `FlashcardLoadOptions.existingTitles` poda del mapa las notas borradas incluso en escaneos filtrados.
- **Mazos por archivo:** `.sinnotas/flashcards/decks.<id>.json` (un registro por mazo con su FSRS y `deletedAt` opcional) + legacy `decks.json` de solo lectura; `FlashcardDeckRepository` fusiona todas las fuentes por id/`updatedAt`/lápidas al leer, así que las copias de conflicto del sincronizador se integran. En Tauri se listan con `list_internal_files` (SAF usa su índice de archivos) y se escriben con `write_flashcard_deck_file` (ruta fija validada en Rust, MIME JSON). No volver al documento único monolítico ni migrar a `.txt`: el problema no era el texto sino la granularidad y la fusión.
- **Esquema v2**: `CardIndexEntry` incluye `page_title` además de `page_path`. Los mazos guardan **títulos**, no rutas, así que el filtro se hace por `page_title`. `flashcardDeckTitlesIncludingChildren()` (`src/store/flashcard-decks.ts`) reúne el mazo y sus submazos (`Padre → Hijo`); el comando Rust usa el mismo criterio sobre `decks.json`. Si cambia el esquema, subir `CARD_INDEX_SCHEMA_VERSION` y `SCHEMA_VERSION` juntos: los cachés viejos se descartan.
- Tests que blindan el contrato: `src/views/flashcard-index-contract.test.ts` (round-trip, versión stale, entradas incompletas, ventana de IDs) y `cargo test repetition_index` (bincode round-trip, schema stale, bytes corruptos, fingerprint orden-independiente). Al tocar el esquema, **ambos deben fallar o pasar juntos**.
- Implementación del esquema: en Tauri, `repetition_index::entries_from_blocks()` + `save_page()` actualizan solo las entradas de la nota guardada; en web/Mobile, `src/store/flashcard-index-store.ts` hace lo mismo desde `VaultStore.savePage()`/`deletePage()`. Los dos usan las mismas funciones `cardId()` / `contentFingerprint()` del contrato TS y el mismo espejo Rust.
- `query_repetition_cards` devuelve **solo IDs + contador**: `query_window()` en `repetition_index.rs` ordena por `due` **en memoria** y aplica `.take(query.limit)` (no hay SQL `ORDER BY … LIMIT`). El frontend nunca recibe `Flashcard[]` completo al abrir.
- `FlashcardsManager.scanPages()` guarda Markdown en `Flashcard.renderSource` y define `question`/`answer` como getters diferidos: DOMPurify se paga solo al mostrar la tarjeta (`materializeCard()` en `updateFlashcardUI`, explorador y `render()` de Mobile). No eliminar esos getters: son la API pública y hacen que el render bajo demanda sea transparente.
- `Flashcard.dueMs` / `lastReviewedMs` se sincronizan en el scan, en `rate()` y en `updateCardInSession()`; `isDue()`, `orderReviewCards()` y el orden del explorador deben usarlos antes que `Date.parse` (el fallback queda solo para tarjetas creadas fuera del scan).
- El índice se actualiza al guardar nota / watcher, **nunca al abrir la vista**. Si algún paso obliga a procesar toda la colección, la fase no está terminada.

## 3.6 Arnés de bóveda grande (humo a escala)

`src/views/large-vault-smoke.test.ts` sintetiza **5.000 notas** y hace humo de las rutas sensibles a escala: índice derivado de tarjetas y sus ventanas, búsqueda de contenido y etiquetas de la omnibar, filtro de Todas las páginas, escaneo del manager, árbol de colecciones, conversión/desconversión de plantillas en `VaultStore`, inserción jerárquica en una nota de miles de bloques, numeración y exportación masiva por lotes.

- **Suite normal**: 4 tarjetas por nota (20.000), rápido en CI.
- **Estrés**: `SINNOTAS_PERF_STRESS=1 npx vitest run src/views/large-vault-smoke.test.ts` simula **200 tarjetas por nota (1.000.000)**. En estrés se omite el escaneo completo del manager porque materializa un objeto por tarjeta; el índice derivado (entradas por bloque + `card_count`) es la representación escalable.
- Los presupuestos (`BUDGET_MS`) detectan comportamiento **cuadrático**, no son benchmarks: no ajustarlos a la baja con medidas de una máquina.
- Al añadir una ruta nueva sensible a escala (buscador, lista, conversión), añádela a este arnés antes de cerrar la fase.

## 4. Checklist antes de responder

- [ ] ¿El cambio lee toda la bóveda o la recorre sin límite? → proponer ventana/paginación/índice.
- [ ] ¿Hay `Promise.all` sobre una lista sin acotar? → lotes o Rust. (Los lotes acotados existentes son correctos.)
- [ ] ¿Los watchers siguen siendo incrementales y con `debounce`?
- [ ] ¿Quedaron imports, tipos, comandos Tauri o estilos sin usar tras el refactor?
- [ ] ¿La app sigue fluida en Desktop y en Mobile/Android WebView con bóveda grande? (verificación manual)

## Referencias rápidas

| Qué | Dónde |
| :--- | :--- |
| Paginación y epochs | `references/BUSQUEDA-INCREMENTAL.md`, `src/store/content-search.ts`, `src/views/flashcard-loader.ts` |
| Lotes de mantenimiento | `src/views/flashcard-maintenance.ts` |
| Topes de caché | `src/store/vault.ts`, `src/views/pdf-view.ts` |
| Backend y comandos | `src-tauri/src/lib.rs`, `src-tauri/src/metadata_cache.rs`, `src-tauri/src/repetition_index.rs` |
| Mapa general | skill `estructure` → `references/Estructure.md` §5, §7.4, §15 |

- **Representación compacta del índice (v3):** `CardIndexFile` guarda páginas internadas, ids de bloque concatenados y entradas de tamaño fijo (`StoredCardEntry`) sin `String` por tarjeta; `card_count` refleja los grupos de oclusión y `flags` los bits de sanguijuela/suspendida/enterrada (desde el frontmatter). Vive en el directorio de datos de la app, **fuera de la bóveda**: es derivado y no debe sincronizarse ni generar conflictos.
- **Presupuestos de rendimiento** (test condicionado por `SINNOTAS_PERF_INDEX`): con 3 M de tarjetas, consulta de ventana < 50 ms, binario ≤ 256 MB y RAM < 300 MB. Medido en release: 37 ms, 231 MB y ~228 MB. No degradar estas cifras sin justificar.
- **Índice de etiquetas del omnibar:** `TagSearchIndex` (`src/views/tag-search.ts`) se actualiza con `VaultVersionView` (reconstrucción estructural + reindexado por epoch) y devuelve como máximo `TAG_RESULTS_LIMIT` (8) filas. En Tauri local la consulta la resuelve Rust (`search_tags`) sobre la caché de metadatos ya cargada, sin leer la bóveda; en web/SAF el índice del front cubre el snapshot completo. No recorrer todas las notas por cada tecla.
- **Caché de metadatos fuera de la bóveda:** `.sinnotas_cache.bin` y su diario delta viven en `app_data_dir()/metadata/<huella>/` (mismo criterio que el índice de tarjetas). La copia antigua en `.sinnotas/incremental/` se migra al cargar; nunca se reescribe en la bóveda.
