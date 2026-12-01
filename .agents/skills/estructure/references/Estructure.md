# Estructure — índice técnico de SinNotas

> **Índice técnico de referencia.** Responde «¿dónde está la pieza que hace que funcione cada cosa?».
> No modifica ni describe cambios en el código: es solo un mapa para llegar al archivo, símbolo,
> comando Rust o clave de almacenamiento exactos.
>
> **Versión del código indexada:** 0.6.2 (`package.json`). **Reconstruido:** 2026-11-30.
> **Convención importante:** este índice **no usa números de línea**. El código crece y las líneas
> se mueven; el dato estable es el **símbolo**. Para localizarlo:
>
> ```bash
> grep -RIn "<símbolo>" src src-tauri/src index.html
> ```
>
> Si un símbolo o ruta de aquí ya no existe, **corrige este índice en el mismo cambio** y avisa en
> la checklist de la fase. No recrear este documento como `docs/Estructure.md`.

---

## 0. Cómo leer este documento

### 0.1 Notaciones

| Notación | Significado |
| :--- | :--- |
| `ruta/archivo.ts` → `simbolo()` | Archivo y símbolo estable a buscar con `grep`. Sin números de línea. |
| `símbolo()` / `símbolo()` | Función o método exportado. Si dice `privado:` no se exporta: está dentro de una clase o módulo. |
| `#[tauri::command] nombre` | Función Rust expuesta al frontend mediante `invoke("nombre")`. |
| `[E] [V] [S] [R] [M]` | Capa: editor, vistas, store, Rust/backend, Mobile. Se usa en §18. |
| `::` en el contenido de una nota | Propiedad inline del outliner (`due-date::`, `occlusion-mode::`), **no** separador de tarjeta. |

### 0.2 Estructura

1. §1 Arquitectura y arranque.
2. §2 Inventario de archivos por carpeta.
3. §3 Modelo de datos y persistencia.
4. §4 `src/editor/` — outliner, Markdown, FSRS, oclusiones, seguridad.
5. §5 `src/store/` — vault, búsqueda, mazos, progreso, índices.
6. §6 `src/views/` — vistas y motores de UI.
7. §7–§10 Mapas transversales: flashcards, grafo, PDF/bibliografía, tareas/diarios.
8. §11 Interfaz: i18n, temas, CSS y componentes.
9. §12 Servicios y utilidades compartidas.
10. §13 Backend Rust / Tauri.
11. §14 Aplicación Mobile.
12. §15 Pruebas, benchmarks y verificación.
13. §16 Build, CI, releases y empaquetado.
14. §17 Documentación existente.
15. §18 Índice funcionalidad → código (búsqueda rápida).
16. §19 Glosario de formatos y convenciones.

### 0.3 Glosario de superficies (nombres canónicos)

| Nombre | Qué es | Archivo de entrada |
| :--- | :--- | :--- |
| **Desktop** | Editor completo de la bóveda: outliner, 8 vistas, flashcards, ajustes, productividad. `document.documentElement.dataset.appMode = "desktop"`. | `src/desktop.ts` (vía `src/main.ts`) |
| **Mobile** | Experiencia de repaso compacta (Android/iOS y emulación): tarjeta, calificación, mazos, FSRS y editor de oclusión responsive. `dataset.appMode = "flashcards"`. | `src/mobile/review-app.ts` (vía `src/main.ts`) |

Desktop y Mobile son **superficies**, no sinónimos de «editor de tarjetas» ni de la vista Flashcards
de Desktop. El cambio entre ellas es solo por consola (`sinNotas.emulateMobile` / `emulateDesktop`
/ `toggleMode`), sin botones en la UI. Preferencias: `sinnotas-review-mode` (fuerza Mobile) y
`sinnotas-mobile-full-mode` (fuerza Desktop), resueltas en `src/app-mode.ts`.

### 0.4 Documentación relacionada (no duplicar)

| Documento | Qué contiene | Cuándo consultarlo |
| :--- | :--- | :--- |
| `README.md` | Visión general, features, quick start, atajos y build por plataforma. | Primer contacto. |
| `docs/SinNotas.md` | Guía técnica y estado: fases, decisiones, comandos. | Contexto histórico. |
| `docs/GUIA-DE-USO.md` / `docs/USER-GUIDE.md` | Guía de usuario (es/en), pantalla por pantalla. | Cómo se usa, no dónde está. |
| `docs/CHECKLIST-CONSOLIDADO.md` | Trazabilidad de ejecución de fases. | Por qué se hizo algo. |
| `docs/CHECKLIST-RECOLECCION-DUE.md` | F0–F10 del recolector due-time. | Due-time. |
| `~/Descargas/Checklist-Fusion-2026-11-30.md` | Hoja de ruta única y fases pendientes. | Estado del trabajo. |
| `docs/RELEASE.md`, `docs/KEYSTORES.md` | Publicación y firma. | Release / APK. |
| `docs/BENCHMARK-2026-10-29.md`, `docs/BENCHMARK-FLASHCARDS-2026-11-29.md` | Rendimiento y caché. | Rendimiento. |

---

## 1. Arquitectura y arranque

### 1.1 Capas

```
index.html  — DOM maestro: 8 vistas + modales + menús contextuales
     │  <script type="module" src="/src/main.ts">
src/main.ts → src/app-mode.ts  — decide superficie
     ├── Desktop → src/desktop.ts ──┐
     └── Mobile  → src/mobile/review-app.ts
                                     │
        src/editor/   src/views/   src/store/   src/services/   src/ui/
                                     │ invoke()
                        src/tauri/commands.ts  — frontera IPC tipada
                                     │
                        src-tauri/src/lib.rs + módulos Rust
                                     │ FS
                    bóveda Markdown + .sinnotas/ + .sinnotas_cache.bin
```

- **Sin React, sin Tailwind.** UI DOM imperativo en `desktop.ts`, `views/` y `mobile/review-app.ts`.
- Runtime: Tauri v2 + TypeScript/HTML/CSS + Vite. Dependencias clave (`package.json`):
  `@tauri-apps/api` y plugins (`clipboard-manager`, `dialog`, `fs`, `http`, `opener`, `os`,
  `process`, `updater`), `dompurify` (saneado), `katex` (matemáticas), `ts-fsrs` 6.0 (FSRS-7).
- Rust (`src-tauri/Cargo.toml`): `tauri` v2, `serde`/`serde_json`, `notify` (watcher), `pdfium`
  (PDF nativo), `reqwest` (metadatos), `walkdir`, `chrono`, `tokio`.
- **Frontera IPC tipada:** `src/tauri/commands.ts` construye los argumentos de `invoke` y normaliza
  las formas que cruzan el puente (caso real: `Backlink` en snake_case desde Rust). Las mutaciones
  que esperan `await` capturan un epoch y usan `isStaleMutation()` (`src/store/epoch-guard.ts`)
  para descartar resultados obsoletos. Cobertura parcial: bóveda, progreso y mazos; el resto de
  `invoke` sigue disperso en `desktop.ts`, vistas y Mobile.

### 1.2 Puntos de entrada

| Archivo | Rol |
| :--- | :--- |
| `index.html` | Documento único: barra lateral, headbar, panel de ajustes con pestañas, 8 vistas (`#view-editor`, `#view-all-pages`, `#view-flashcards`, `#view-graph`, `#view-pdf`, `#view-bibliography`, `#view-kanban`, `#view-journals`), 4 menús contextuales, modales y splash. |
| `src/main.ts` | `bootstrap()`: escribe `__APP_MODE__` en `dataset.appMode`, importa `app-mode`, decide superficie y carga dinámicamente `desktop` o `mobile/review-app`. |
| `src/app-mode.ts` | `resolveAppMode()`, `resolveSurfaceMode()`, `shouldUseMobileFullEditor()`, `readSurfaceRequest()`, `requestMobileMode()`, `requestDesktopMode()`, `requestReviewMode()`, `requestDesktopEditor()`, `isFlashcardsMode()`. Claves `REVIEW_MODE_STORAGE_KEY`, `FULL_EDITOR_STORAGE_KEY`, `MOBILE_MODULES_KEY`. |
| `src/boot-invariants.ts` | `shouldRenderEditorOnBoot()`, `needsEditorHydration()`. |
| `src/splash.ts` | `hideAppSplash()`: oculta `#app-splash` con duración mínima y fade. |
| `src/mobile/android-safe-area.ts` | `installAndroidSafeArea()`, `applyAndroidSafeArea()` para Android con editor completo. |
| `vite.config.ts` | Define `__APP_MODE__` y reparte chunks (`katex`, `sanitizer`, `tauri-api`). |
| `tsconfig.json` | Strict, `noUnusedLocals`, `noUnusedParameters`, `moduleResolution: bundler`, `noEmit`. |

### 1.3 Flujo de arranque

1. `index.html` carga `/src/main.ts` como módulo.
2. `src/main.ts` escribe `__APP_MODE__` en `document.documentElement.dataset.appMode`.
3. Importa `./app-mode` y calcula `platformMode = resolveAppMode()` (salvo build ya `flashcards`),
   `request = readSurfaceRequest()` y `surfaceMode = resolveSurfaceMode(platformMode, request)`.
4. Si `surfaceMode === "desktop"`: si `shouldUseMobileFullEditor(...)` añade `body.mobile-full-editor`
   e instala el safe area; luego `await import("./desktop")` → `initializeDesktopApp()`.
5. Si no: `await import("./mobile/review-app")` → `mountMobileReviewApp()`.

---

## 2. Inventario de archivos por carpeta

Responsabilidad y símbolos clave. Para el detalle de cada subsistema, ver las secciones siguientes.

### 2.1 Raíz de `src/`

| Archivo | Responsabilidad / símbolos |
| :--- | :--- |
| `main.ts` | Bootstrap y elección de superficie. |
| `app-mode.ts` | Modos de app y preferencias de superficie (ver §1.2). |
| `desktop.ts` | Aplicación Desktop completa. Contiene las 8 vistas, ajustes, menús, atajos, editor de bloques, editor de oclusiones (`openImageOcclusionEditor`, `renderImageOcclusionEditor`, `fitOcclusionImageToViewport`), repaso (`selectOcclusionMasks`), Pomodoro, etc. Es un módulo grande: buscar siempre por símbolo. |
| `i18n.ts` | `translate()`, `currentLanguage()`, `setLanguagePreference()`, `onLanguageChange()`, `initializeLocalization()`. Idiomas: `es`, `en`, `zh` + preferencia `auto`. |
| `types.ts` | `BlockNode`, `PageData`, `PageRevision`, `Flashcard`, `FlashcardType`, `OcclusionMode`, `ImageOcclusionRegion`, `KanbanStatus`, `KanbanTask`, `ViewType`, `Backlink`, `CursorState`, tipos de grafo, PDF y snapshots. |
| `typography.ts` | `FONT_SIZE_DEFINITIONS`, `readFontSizes()`, `writeFontSize()`, `applyFontSizes()`, `activeFontFamily()`, `mobileFontScale()`. |
| `shortcuts.ts` | `SHORTCUT_DEFINITIONS`, `EDITABLE_SHORTCUT_IDS`, `matchesShortcut()`, `assignBinding()`, `resetBinding()`, `loadCustomBindings()`. |
| `gamepad.ts` | `GamepadListener`, `GamepadStateTracker`, `CONTROLLER_PRESETS`, `parseGamepadProfile()`, perfiles y bindings. |
| `periodic-elements.ts` | `CHEMICAL_ELEMENTS`, `MOLECULE_STAGES`, `progressStageFromPoints()` (visualización de progreso). |
| `boot-invariants.ts`, `splash.ts`, `deck-title.ts` | Invariantes de arranque, splash, normalización de títulos de mazo (`splitDeckTitle`, `sanitizeDeckTitle`). |

### 2.2 `src/editor/`

| Archivo | Responsabilidad / símbolos |
| :--- | :--- |
| `tree-engine.ts` | Outliner: `generateId()`, `cloneTree()`, `findNodeLocation()`, `getFlatVisibleBlocks()`, `removeBlocks()`, `insertBlockAfter()`, `indentBlocks()`, `moveBlocksTo()`, `deleteOrMergeBlock()`, `toggleTaskStatus()`, `applyFormatting()`, `toggleCollapse()`. |
| `markdown.ts` | `renderMarkdownToHtml()`, `renderInlineToSafeHtml()`, `sanitizeHtml()`, `stripCardTag()`, `isSystemPropertyLine()`, `stripSystemProperties()`. |
| `markdown-table.ts` | `findMarkdownTableRanges()`, `editMarkdownTable()`, `editMarkdownTableCell()`, `serializeMarkdownTable()`. |
| `fsrs.ts` | `defaultFSRSParams`, `FSRS7_WEIGHT_COUNT` (34), `computeDueDate()`, `FSRSEngine`, `DAY_MS`. |
| `fsrs-settings.ts` | `loadFSRSParameters()`, `saveFSRSParameters()`, `normalizeFSRSParameters()`, `parseLearningSteps()`, `formatLearningSteps()`. Clave `FSRS_SETTINGS_KEY`. |
| `image-occlusion.ts` | `parseImageOcclusions()`, `parseOcclusionMode()`, `setOcclusionModeInContent()`, `replaceImageOcclusionsInContent()`, `occlusionGroupKey()`, `selectOcclusionMasks()`, `assignOcclusionGroupIds()`, `occlusionFitScale()`, `appendOcclusionMasks()`, `occlusionGroupFrames()`, `groupOcclusionRegions()`, `ungroupOcclusionRegions()`. |
| `occlusion-editor-contract.ts` | `OCCLUSION_EDITOR_FEATURES`, `missingOcclusionEditorFeatures()`. Contrato compartido Desktop/Mobile. |
| `image-attachment.ts` | `parseImageAttachment()`, `buildAttachmentMarkdown()`, `resolveEditedAttachment()`, `isInlineImageSource()`. |
| `image-bytes.ts` | `detectRasterImageMime()`, `normalizeRasterImageFile()`. |
| `flashcard-markers.ts` | `splitBlockProperties()`, `isFlashcardBlockContent()`, `removeFlashcardMarkers()`. Única primitiva de borrado de marcadores. |
| `flashcard-target.ts` | `resolveCardTargetIds()`. |
| `rating-keys.ts` | `DEFAULT_RATING_KEYS`, `normalizeRatingKeys()`. |
| `history.ts` | `DocumentHistory` (undo/redo de la nota). |
| `html.ts`, `math.ts`, `url-safety.ts` | `escapeHtml()`, `renderMathToHtml()`, `sanitizeRemoteImageUrl()`, `isAllowedRemoteImageUrl()`, `resolveAllowedRemoteImageUrl()`. |
| `paste-sanitizer.ts`, `plain-text-paste.ts` | `sanitizePastedHtmlToMarkdown()`, `insertPlainTextAtSelection()`. |
| `note-search.ts`, `note-scroll-nav.ts`, `scroll-restore.ts` | Búsqueda en bloques plegados, navegación de scroll, `isUserScrollKey()`. |

### 2.3 `src/store/`

| Archivo | Responsabilidad / símbolos |
| :--- | :--- |
| `vault.ts` | `VaultStore`, `VaultVersionView`, `initialVaultPages`, `isSafVaultRoot()`, `isMetadataOnlyBoot()`. Caché LRU acotada (`MAX_LOADED_PAGES`). |
| `content-search.ts` | `ContentSearchIndex`, `collectTextBlocks()`, `buildSnippet()`, `locateMatch()`. |
| `epoch-guard.ts` | `isStaleMutation()`. |
| `flashcard-decks.ts` | `FlashcardDeckRepository` y validación/normalización de mazos (`addFlashcardDeck()`, `deleteFlashcardDeck()`, `migrateLegacyFlashcardSelection()`). |
| `flashcard-deck-storage.ts` | `FLASHCARD_DECKS_INTERNAL_PATH`, persistencia en `.sinnotas/flashcards/decks.json`. |
| `flashcard-index-store.ts` | `FlashcardIndexStore`, `entriesFromPage()` (índice derivado Fase 7). |
| `review-progress.ts` | `ReviewProgressStore`, `parseReviewProgress()`, `mergeReviewProgress()`, `readReviewYearEntries()`. Shards mensuales. |
| `focus-log.ts` | `loadFocusLog()`, `recordFocusSession()`, `clearFocusLogScope()`, `readFocusYearEntries()`. |
| `log-scope.ts`, `normalize-page.ts`, `pinned-frontmatter.ts`, `sidebar-selection.ts`, `wikilinks.ts`, `export.ts` | Borrado por ámbito, normalización de notas, fijadas en frontmatter, selección de sidebar, wikilinks (`collectOutgoingLinks()`), exportación (`exportVaultAsMarkdownZip()`, `printVaultAsPdf()`). |

### 2.4 `src/views/`

| Archivo | Responsabilidad / símbolos |
| :--- | :--- |
| `flashcards-manager.ts` | `FlashcardsManager`: escaneo, cola, FSRS, oclusiones agrupadas, due-time. Ver §7. |
| `flashcard-loader.ts` | `FlashcardLoader` con lotes adaptativos y rendering diferido. |
| `flashcard-maintenance.ts` | `runFlashcardMaintenance()` por lotes con abort y progreso. |
| `flashcard-index-contract.ts` / `flashcard-index-loader.ts` | Contrato y carga del índice derivado (ventanas, epochs). Ver §7.4. |
| `flashcard-decks.ts` | Árbol de mazos (`buildDeckTree()`, `flattenDeckRows()`, `searchDeckTree()`). |
| `flashcard-test-matrix.ts` | Matriz de pruebas de tarjetas: `CARD_VARIANTS`, `OCCLUSION_MODES`, `pageForVariant()`, `cardsForVariant()`. |
| `review-target.ts` | `findReviewCardTarget()`, `locateReviewBlock()`, `reviewCardIdForBlock()`. |
| `image-source.ts` | `createImageBlobUrl()`, `imageUrlLoads()`, `decodeImageSource()`. |
| `virtual-list.ts` | `VirtualList<T>`, `computeVisibleRange()`. |
| `all-pages-view.ts`, `all-pages.ts`, `all-pages-filters.ts`, `all-pages-view-config.ts` | Vista «Todas las páginas», ordenación, filtros rápidos y configuración de columnas. |
| `graph-view.ts`, `graph-physics.ts`, `graph-settings.ts`, `graph-settings-ui.ts`, `graph-labels.ts`, `graph-neighborhood.ts` | Grafo y mapa conceptual. Ver §8. |
| `pdf-view.ts` | Lector PDF. Ver §9. |
| `bibliography-view.ts`, `bibliography.ts`, `bibliography-lookup.ts` | Bibliografía y búsqueda DOI/ISBN. Ver §9. |
| `kanban-view.ts`, `kanban-cleanup.ts`, `journals-view.ts` | Tareas y diarios. Ver §10. |
| `review-heatmap.ts`, `review-analytics.ts`, `stats-chart.ts`, `focus-analytics.ts` | Actividad, quipu y estadísticas. |
| `pomodoro-beads.ts` | `buildPomodoroBeads()`, `renderPomodoroBeads()`, `beadPosition()`. |
| `card-mini-editor.ts`, `custom-select.ts`, `ui/*` | Mini-editor de tarjetas, selector personalizado y utilidades de UI. |

### 2.5 `src/mobile/`, `src/services/`, `src/tauri/`, `src/ui/`, `src/review/`, `src/settings/`

Ver §14 (Mobile), §12 (servicios) y §11 (UI). `review/card-editor.ts` exporta `configureCardEditor()` y
`closeCardEditor()` (editor de tarjeta compartido); `settings/shortcuts-ui.ts` exporta
`renderShortcutSettings()` y `refreshShortcutModalBindings()`.

### 2.6 `src-tauri/src/`

| Archivo | Responsabilidad |
| :--- | :--- |
| `lib.rs` | Registro de comandos, watcher de la bóveda, SAF, imágenes, progreso, PDF y estado de escritorio. |
| `snapshots.rs` | Revisions/snapshots (`get_snapshot_state`, `activate_snapshots`, `read_note_snapshots`…). |
| `metadata_cache.rs` | Caché de metadatos y arranque (`is_metadata_only_boot`). |
| `repetition_index.rs` | Índice derivado de flashcards (Fase 7): `CardIndexEntry`, `card_id()`, `fingerprint()`, `entries_from_blocks()`. |
| `content_search.rs` | `search_content` paginado. |
| `remote_image.rs` | `fetch_remote_image` con IP fijada y validación. |
| `bibliography_lookup.rs` | `bibliography_lookup` (DOI/ISBN). |
| `pdf/` | `engine.rs`, `storage.rs` y módulos auxiliares del lector PDF nativo. |
| `perf_e2e_tests.rs` | Pruebas de rendimiento (no se ejecutan en `cargo test` normal). |

---

## 3. Modelo de datos y persistencia

### 3.1 Tipos base (`src/types.ts`)

- `BlockNode`: bullet del outliner. `id`, `content`, `children`, `collapsed`, `properties` derivadas.
- `PageData`: `id`, `title`, `blocks`, `createdAt`/`updatedAt` cuando aplica.
- `Flashcard`: `id`, `blockId`, `pageTitle`, `type`, pregunta/respuesta, `imageSource`,
  `imageOcclusion`, `imageOcclusions`, `occlusionAllRegions`, `occlusionMode`, `cId`, FSRS y fechas.
- `ImageOcclusionRegion`: `source`, `x`, `y`, `width`, `height`, `shape`, `points`, `color`, `hint`,
  `rotation`, `cId` (id de grupo). Coordenadas fraccionarias 0..1.
- `OcclusionMode`: `"hide-one" | "hide-all"`.
- `KanbanTask` / `KanbanStatus`: `todo | doing | done` (prefijos `TODO/DOING/DONE`).
- `Backlink`, `CursorState`, `ViewType`, `GraphNode/GraphLink`, tipos PDF y snapshots.

### 3.2 Propiedades inline en las notas (`clave:: valor`)

| Propiedad | Uso |
| :--- | :--- |
| `card-s::`, `card-tag::` | Marcadores de tarjeta y metadatos del sistema. |
| `due-date::` | **Única verdad** del vencimiento, con precisión de milisegundos. `isDue()` la prioriza. |
| `interval-days::`, `ease-factor::` | Estado FSRS. `interval-days::0` **no** implica «siempre vencida». |
| `last-reviewed::`, `created-at::` | Trazación FSRS. |
| `image-occlusions::` | Regiones de oclusión serializadas; una tarjeta por `occlusionGroupKey`. |
| `occlusion-mode::` | `hide-one` / `hide-all`; persistido por `setOcclusionModeInContent()`. |
| `card-*::` | Propiedades de sistema de tarjeta; `removeFlashcardMarkers()` las distingue del texto visible. |

**Tipos de tarjeta:** básica con `#card`, cloze con `==…==` (y `{{c1::…}}`), oclusión de imagen.
El formato inline `Pregunta :: Respuesta` **ya no genera tarjeta**: `::` es solo separador de propiedades
(`src/editor/flashcard-markers.ts`).

### 3.3 Claves de `localStorage`

Agrupadas por funcionalidad (buscar la clave exacta con `grep -RIn '"sinnotas-' src`):

| Grupo | Claves |
| :--- | :--- |
| Bóveda y superficie | `sinnotas-vault-v4`, `sinnotas-vault-registry-v1`, `sinnotas-active-vault-root`, `sinnotas-active-vault-name`, `sinnotas-review-mode`, `sinnotas-mobile-full-mode`, `sinnotas-mobile-modules`, `sinnotas-review-device-id`. |
| Flashcards | `sinnotas-flashcard-decks-v1`, `sinnotas-flashcard-active-deck-v1`, `sinnotas-flashcard-pages`, `sinnotas-flashcard-review-order`, `sinnotas-flashcard-progress`, `sinnotas-flashcard-settings-section`, `sinnotas-flashcard-sort`, `sinnotas-flashcard-explorer-sort`, `sinnotas-flashcard-heatmap-settings`, `sinnotas-flashcard-productivity-panel-hidden`, `sinnotas-repetition-index-v1`, teclas `sinnotas-flashcard-key-{again,hard,good,easy}`. |
| FSRS y mazos | `sinnotas-fsrs-settings`. |
| Progreso y foco (espejo local) | `sinnotas-review-progress-v1`, `sinnotas-focus-log-v1`. |
| Tema y tipografía | `sinnotas-theme`, `sinnotas-visual` (clave heredada que el arranque limpia), `sinnotas-accent`, `sinnotas-font`, `sinnotas-system-font`, `sinnotas-font-size-*`, `sinnotas-font-defaults-version`, `sinnotas-page-width`, `sinnotas-glow-intensity`. |
| Vistas | `sinnotas-last-view`, `sinnotas-last-page-id`, `sinnotas-sidebar-collapsed`, `sinnotas-sidebar-width`, `sinnotas-settings-tab`, `sinnotas-all-pages-sort`, `sinnotas-all-pages-widths`, `sinnotas-all-pages-view-v1`, `sinnotas-kanban-hide-completed`, `sinnotas-journals-page`, `sinnotas-journals-page-size`, `sinnotas-graph-settings`, `sinnotas-graph-settings-v2`, `sinnotas-graph-node-colors`, `sinnotas-pdf-editor-split`, `sinnotas-pdf-editor-split-ratio`, `sinnotas-pdf-retention`, `sinnotas-split-view`, `sinnotas-split-open`, `sinnotas-split-reference-page(s)`. |
| Pomodoro / gamepad / i18n | `sinnotas-pomodoro-*`, `sinnotas-gamepad-*`, `sinnotas-language`, `sinnotas-custom-shortcuts`, `sinnotas-learning-mode`, `sinnotas-web-attachments`, `sinnotas-revisions-*`. |

### 3.4 Archivos en la bóveda

| Ruta | Contenido |
| :--- | :--- |
| `.sinnotas/` | Metadatos internos. `.sinnotas/flashcards/decks.json` (mazos), `.sinnotas/documents/links.json`, `.sinnotas/chronos/` (config por nota), `.sinnotas/revisions/*.json` (snapshots). |
| `.sinnotas/progress/reviews/YYYY-MM.json` + `index.json` | Diario de repasos en shards mensuales (≤5 MB por archivo; en memoria se acota a 365 días / 50.000 entradas). Legacy: `.sinnotas/progress/reviews.json`. |
| `.sinnotas/progress/focus/YYYY-MM.json` + `index.json` | Shards equivalentes para el registro de foco. |
| `.sinnotas/repetition/cards-index.bin` | Índice derivado de tarjetas para el explorador virtualizado (Fase 7), generado en Rust. |
| `.sinnotas_cache.bin`, `.sinnotas_cache_delta.log` | Caché de metadatos y delta del watcher. |

### 3.5 Almacenamiento web

`src/services/web-attachments.ts` guarda imágenes en IndexedDB con claves `sinnotas-web-attachments`
y expone `isWebAttachmentSource()`, `saveWebAttachment()`, `getWebAttachmentUrl()`. En Tauri **no**
se usa esta ruta: `resolveImageUrl` (`src/desktop.ts`) solo llama a `getWebAttachmentUrl()` cuando
`!isTauri()`; en Desktop se resuelve por IPC (`resolve_image_path` / `read_image_data`).

---

## 4. `src/editor/` — el núcleo del editor

### 4.1 Outliner y Markdown

- **`tree-engine.ts`**: operaciones puras sobre el árbol de bloques. Toda inserción/borrado/indentación
  pasa por aquí: `insertBlockAfter()`, `indentBlocks()`, `moveBlocksTo()`, `deleteOrMergeBlock()`,
  `toggleTaskStatus()`, `applyFormatting()`. Preserva la indentación de cada línea.
- **`markdown.ts`**: `renderMarkdownToHtml()` usa DOMPurify; `isSystemPropertyLine()` distingue las
  propiedades `clave:: valor` del texto visible. `stripCardTag()` quita `#card` sin tocar el resto.
- **`markdown-table.ts`**: detección y edición de tablas (`findMarkdownTableRanges()`,
  `applyTableEdit()`).
- **`html.ts` / `paste-sanitizer.ts`**: `escapeHtml()`, `sanitizePastedHtmlToMarkdown()`, con topes
  `MAX_PASTED_HTML_LENGTH` y `MAX_PASTED_MARKDOWN_LENGTH`.

### 4.2 FSRS (`fsrs.ts`, `fsrs-settings.ts`)

- `FSRS7_WEIGHT_COUNT = 34`: los 34 pesos de FSRS-7. `defaultFSRSParams` y `FSRSEngine` envuelven
  `ts-fsrs` 6.0.
- `computeDueDate(reviewedAt, intervalDays)`: precisión real por debajo de 1 día; a partir de 1 día
  redondea a medianoche. **Decisión registrada: no cambiar** este comportamiento (checklist Fase A7).
- `loadFSRSParameters()` / `saveFSRSParameters()` normalizan pesos, pasos de aprendizaje/reaprendizaje
  y `maximumInterval` desde `sinnotas-fsrs-settings`. Mazos pueden tener FSRS propio (`deckFSRSSettings`).
- `DAY_MS = 86_400_000`.

### 4.3 Oclusiones de imagen (`image-occlusion.ts`)

- Formato `image-occlusions::` con regiones normalizadas por `normalizeImageOcclusionRegion()`.
- **Agrupación:** `cId` identifica el grupo. `occlusionGroupKey()` produce la huella estable; cada
  grupo genera **una tarjeta**, con `occlusionAllRegions` = todas las regiones del grupo y
  `occlusionMode` = `hide-one`/`hide-all`.
- `selectOcclusionMasks(regions, mode, target)`: devuelve las máscaras visibles en pregunta/respuesta.
  `hide-one` oculta la región objetivo; `hide-all` oculta todas.
- `assignOcclusionGroupIds()` reasigna ids de grupo al guardar; `groupOcclusionRegions()` /
  `ungroupOcclusionRegions()` implementan Agrupar/Desagrupar en ambos editores.
- `occlusionRegionsMatch()` compara regiones (geometría y grupo) para detectar cambios; `occlusionFitScale()` ajusta la imagen al viewport **sin agrandarla**, para que las máscaras
  porcentuales sigan coincidiendo con lo pintado. `appendOcclusionMasks()` inyecta los divs `.mask`.
- `parseOcclusionMode()` / `setOcclusionModeInContent()` leen/escriben `occlusion-mode::` sin
  alterar el resto del bloque.
- `occlusion-editor-contract.ts` define `OCCLUSION_EDITOR_FEATURES` y
  `missingOcclusionEditorFeatures()`: si una capacidad existe solo en un editor, el test falla.

### 4.4 Seguridad y utilidades

- `url-safety.ts`: `sanitizeRemoteImageUrl()` y `resolveAllowedRemoteImageUrl()` bloquean hosts
  privados, multicast y localhost; junto con `fetch_remote_image` de Rust (IP fijada).
- `history.ts`: `DocumentHistory` para undo/redo. `scroll-restore.ts`: `isUserScrollKey()` evita
  restaurar el scroll cuando el usuario está navegando con el teclado.

---

## 5. `src/store/` — vault, búsqueda, mazos y progreso

- **`VaultStore`** (`vault.ts`): carga, guarda y sincroniza la bóveda con el watcher Rust. Mantiene
  caché LRU acotada (`MAX_LOADED_PAGES`) y `VaultVersionView` (`getStructural`, `getPageVersion`)
  para que los índices sepan si recrearse o reindexar solo las notas cambiadas.
- **`ContentSearchIndex`** (`content-search.ts`): `search(query, limit = 25)`. `update()` usa
  `VaultVersionView`: si cambia la estructura reconstruye; si no, reindexa solo notas con epoch
  distinto.
- **`FlashcardDeckRepository`** (`flashcard-decks.ts`): gestiona los mazos en `.sinnotas/flashcards/decks.json`
  con validación, tombstones y migración legacy. `resolveFlashcardDeckPageTitles()` resuelve la
  selección de páginas, incluidos hijos.
- **`FlashcardIndexStore`** (`flashcard-index-store.ts`) + `views/flashcard-index-contract.ts`:
  índice derivado de tarjetas (`CARD_INDEX_SCHEMA_VERSION`, `cards-index.bin`) con ventanas de ids
  (`CardIdWindow`, `INDEX_WINDOW_LIMIT`) y epochs para consultas paginadas en Rust.
- **`ReviewProgressStore`** (`review-progress.ts`): shards mensuales; `mergeReviewProgress()`
  fusiona cambios sin perder los de otro dispositivo; `readReviewYearEntries()` para analíticas.
- **`focus-log.ts`** y **`log-scope.ts`**: registro de foco y borrado por ámbito (día/mes/año/todo).
- **`export.ts`**: `exportVaultAsMarkdownZip()`, `exportVaultAsJson()`, `exportVaultAsCsv()`,
  `printVaultAsPdf()`.

---

## 6. `src/views/` — vistas y motores de UI

- **`FlashcardsManager`** (`flashcards-manager.ts`): el motor de repaso. Ver §7.
- **`FlashcardLoader`** (`flashcard-loader.ts`): escaneo en lotes adaptativos (16→64), hidratación
  diferida y `setDetectedCards()` una sola vez al terminar. Fase 3 acota el escaneo al mazo activo
  con `allowedTitles` / `allowedKey` (la request se considera válida por rutas+versión+clave, no por
  identidad del array).
- **`VirtualList<T>`** (`virtual-list.ts`): `overscan`, `keyFor` y altura estimada. La usan el
  Kanban y el explorador de flashcards. Retroenlaces e historial usan paginación por botón
  (`BACKLINK_PAGE_SIZE`, `REVISION_PAGE_SIZE`, comandos `find_backlinks_page`).
- **`CustomSelect`** (`custom-select.ts`): `migrateSelect()` y `syncCustomSelect()` convierten los
  `<select>` nativos en desplegables con estilo de la app. La lista de migraciones está en
  `desktop.ts` (bloque «selector personalizado»).
- **Vistas**: `all-pages-view.ts`, `graph-view.ts`, `pdf-view.ts`, `bibliography-view.ts`,
  `kanban-view.ts`, `journals-view.ts`. Cada vista exporta un `configure…View(host)` o una clase
  `…View`, y `desktop.ts` la monta en su `#view-*`.
- **Analíticas**: `review-heatmap.ts` (`buildReviewHeatmapQuipu()`: 12 hilos, nudo rectangular por
  semana; el antiguo `buildReviewHeatmapSnake` no existe), `review-analytics.ts`,
  `focus-analytics.ts`, `stats-chart.ts` (`renderStatsChart()`).
- **`pomodoro-beads.ts`**: las 34 cuentas se generan por longitud de arco en una cápsula 220×58;
  virado escalonado de rojo→verde (enfoque), azul→verde (progresivo) y verde→rojo (descanso).

---

## 7. Flashcards y repaso espaciado — mapa transversal

### 7.1 `FlashcardsManager` (`src/views/flashcards-manager.ts`)

Métodos públicos principales: `scanPages(pages, countOnly?)`, `setDetectedCards()`,
`setIncludeAllCards()`, `restartWithAllCards()`, `refreshCard()`, `refreshCardSchedule()`,
`getCardStatsByPage()`, `countDueCards()`, `refreshDueQueue()`, `appendDueCards(now)`,
`countCardsCheap()`, `rate()`, `reveal()`, `getRatingPreviews()`.

- **`scanPages()`** genera tarjetas con `includeAllCards`, filtro de páginas (`applyPageFilter()`),
  `dueCandidates()` y `countOnly` para conteos baratos.
- **Oclusión agrupada:** una tarjeta por `occlusionGroupKey`; `imageOcclusions` = regiones del grupo,
  `occlusionAllRegions` = todas, `occlusionMode` = modo persistido. `countCardsCheap()` usa
  `max(1, grupos)` para no contar de más.
- **Due-time:** `isDue(card, now)` privado; `due-date::` finita es la única verdad (precisión ms).
  `parseIsoMs()`, `syncNumericDates()` y `splitCardSource()` normalizan fechas y origen.
  `appendDueCards(now)` añade tarjetas vencidas sin duplicar ni reordenar; `refreshDueQueue()`
  reconstruye la cola. `Flashcard.dueMs` / `lastReviewedMs` (numéricos, sincronizados en
  `syncNumericDates()`, `rate()` y `updateCardInSession()`) son la lectura rápida antes que
  `Date.parse`. En Desktop, `scheduleFlashcardDueRecheck()` / `refreshDueFlashcardQueue()`
  (en `desktop.ts`) rechequea cada **30 s**; en Mobile hace lo mismo `review-app.ts`.
- **FSRS:** `rate()` usa `FSRSEngine` y actualiza `due-date::`, `interval-days::`, `ease-factor::` y
  `last-reviewed::` en el bloque; `CardScheduleSnapshot` permite deshacer la calificación.

### 7.2 Objetivo de repaso (`src/views/review-target.ts`)

`findReviewCardTarget(card)`, `locateReviewBlock()`, `reviewCardIdForBlock()`. La huella de oclusión
usa `occlusionFingerprintDiscriminator(...)` (discriminador `groups.size > 1 ? key : ""`);
`cardFingerprintMatches()` comprueba la coincidencia para que dos tarjetas de un mismo grupo no se
confundan al buscar el bloque (tanto en Desktop como en Mobile).

### 7.3 Mantenimiento (`src/views/flashcard-maintenance.ts`)

`runFlashcardMaintenance()` procesa lotes con `FlashcardMaintenanceProgress`, soporta abort y
devuelve `FlashcardMaintenanceResult`. Lo usan el explorador, el menú contextual y los ajustes
avanzados para borrar marcadores con `removeFlashcardMarkers()`.

### 7.4 Índice derivado (Fase 7)

- Rust: `src-tauri/src/repetition_index.rs` → `CardIndexEntry`, `card_id()`,
  `fingerprint()`, `entries_from_blocks()`, `fingerprint_for_vault()`. Comando `query_repetition_cards`
  con `RepetitionQuery` y ventanas `CardIdWindow`.
- Frontend: `views/flashcard-index-contract.ts` (`cardId()`, `contentFingerprint()`,
  `CARD_INDEX_SCHEMA_VERSION`, `CARD_INDEX_RELATIVE_PATH`), `flashcard-index-loader.ts`
  (`loadFlashcardsFromIndex()`), `store/flashcard-index-store.ts`.
- Logs con prefijo `[chasqui]` (`[fase7]` es obsoleto y no se emite); clave
  `sinnotas-repetition-index-v1`; archivo `.sinnotas/repetition/cards-index.bin`.
  `notasEscaneadas` indica IDs de la ventana. Si el índice no sirve, hay fallback a `scanPages()`.

### 7.5 Matriz de pruebas

`src/views/flashcard-test-matrix.ts` define 3 tipos de tarjeta (`basic #card`, `cloze ==…==`,
`oclusión`) × 2 superficies (`style.css` Desktop, `mobile.css` Mobile), más variantes
`OCCLUSION_MODES`. Se usa desde `flashcard-image-layout.test.ts` y la amplían las skills
`calidad-pruebas` y `diseno-visual`.

---

## 8. Grafo y mapa conceptual — mapa transversal

- `views/graph-view.ts` → `GraphView`; `views/concept-map-view.ts` → `ConceptMapView`.
- `views/graph-physics.ts`: `physicsStep()`, `applyCollisionForce()`, `shouldStopSimulation()`,
  `centerNodesInCanvas()` (centra la **caja envolvente**, no el offset; no recentrar si el usuario
  hizo zoom/pan), `computeRevealOrder()`.
- `views/graph-settings.ts`: `loadGraphSettings()`, `saveGraphSettings()`, `colorForPage()`,
  `toPhysicsConfig()`. Claves `sinnotas-graph-settings(-v2)`, `sinnotas-graph-node-colors`.
- `views/graph-neighborhood.ts`, `graph-labels.ts`, `graph-settings-ui.ts` y
  `src-tauri/src/lib.rs` → comando `graph_links`. `ContentSearchIndex` y `graph_view` comparten
  el patrón de índice incremental con epochs.

---

## 9. Documentos PDF y bibliografía — mapa transversal

- **PDF**: `views/pdf-view.ts` → `PdfReaderView` con `PdfReaderHost`; backend en
  `src-tauri/src/pdf/engine.rs` y `storage.rs` (pdfium nativo). Comandos `pdf_list`,
  `export_page_text`. Hojas `src/pdf.css`. Sangría y split del editor en `sinnotas-pdf-editor-split*`.
- **Bibliografía**: `views/bibliography.ts` define las propiedades `type::`, `status::`,
  `author::`, `year::`, `cover::`, `link::`, `rating::` y helpers (`isBibliographyPage()`,
  `applyBibliographyPatch()`, `bibliographyWikilink()`). `views/bibliography-view.ts` →
  `BibliographyView`. `views/bibliography-lookup.ts` valida DOI/ISBN y URLs permitidas; el
  comando Rust `bibliography_lookup` resuelve los metadatos. Hojas `src/bibliography.css`.

---

## 10. Tareas, diarios y productividad — mapa transversal

- `views/kanban-view.ts` → `KanbanManager` con `KANBAN_TASKS_PER_PAGE = 50`, paginación
  `kanbanPageFor()`; el paginador se oculta cuando `totalPages <= 1`. `views/kanban-cleanup.ts`
  agrupa tareas completadas por página para borrarlas en lote.
- `views/journals-view.ts` → `configureJournalsView()`, `localDateKey()`, `renderJournalsView()`.
- `src/periodic-elements.ts`: `CHEMICAL_ELEMENTS`, `MOLECULE_STAGES`, `progressStageFromPoints()`
  (visualización de progreso por etapas).
- `views/pomodoro-beads.ts` y los controles del Pomodoro en `desktop.ts` / `review-app.ts`.
- `views/review-heatmap.ts` (quipu de actividad anual), `focus-analytics.ts`, `stats-chart.ts`.

---

## 11. Interfaz: internacionalización, temas, CSS y componentes

### 11.1 i18n

`src/i18n.ts`: `translate(key)`, `currentLanguage()`, `setLanguagePreference()`,
`onLanguageChange()`, `initializeLocalization()`. Idiomas `es`/`en`/`zh` y preferencia `auto`.
Los textos nuevos deben tener las tres traducciones (skill `traducciones-ui`); el test
`src/i18n-coverage.test.ts` vigila la cobertura. Atributos `data-i18n` en `index.html` y en el DOM
generado por `review-app.ts`.

### 11.2 Temas y CSS

- **Un único estilo visual: Simple**, con modo claro (`data-theme="light"`) y oscuro (sin el
  atributo, predeterminado). Se eliminaron `material-aero.css`, `theme-lino.css` y
  `theme-dracula.css`: sus tokens y componentes quedaron integrados en `src/style.css`.
  No existe `data-visual` ni `sinnotas-visual`; el arranque limpia la clave heredada.
- `src/style.css` es la hoja de Desktop: tokens `--ls-*` y `--md-*`, alturas
  `--ls-control-height-sm/md/lg` (32/40/46 px), tipografía `--ls-font-size-control` =
  `calc(13px * var(--ls-font-scale, 1))`. Regla base `button { font: inherit; font-size: … }`.
- `src/mobile/mobile.css` es la **única** hoja de Mobile: no importa `style.css` ni hojas de tema.
  Define en `:root` un **puente** que deriva `--md-*` / `--ls-*` de `--mobile-*`
  (`--md-primary: var(--mobile-accent)`, `--md-outline-variant: var(--mobile-border)`, etc.).
  Si aparece un borde `0px none` en Mobile, sospecha de un token sin puente.
- Otras hojas: `src/pdf.css`, `src/bibliography.css`.
- Componentes: `views/custom-select.ts` (`migrateSelect`/`syncCustomSelect`), `src/typography.ts`,
  `settings/shortcuts-ui.ts`, `ui/toast.ts` (`showToast()`), `ui/navigation-history.ts`.

---

## 12. Servicios y utilidades compartidas

| Servicio | Símbolos / rol |
| :--- | :--- |
| `services/updater.ts` | `checkForUpdates()`, `installAvailableUpdate()`, `detectInstallKind()`, `getUpdateState()`. URL fija del manifiesto; soporta Desktop y Android. |
| `services/update-utils.ts` | `parseVersion()`, `compareVersions()`, `parseReleaseManifest()`, `isAllowedUpdateUrl()`, `bytesToHex()`. |
| `services/web-attachments.ts` | IndexedDB de imágenes en modo web (ver §3.5). |
| `tauri/commands.ts` | Wrappers tipados de `invoke` (ver §13.3). |
| `ui/toast.ts`, `ui/navigation-history.ts` | Notificaciones y historial de navegación. |
| `review/card-editor.ts` | `configureCardEditor()`, `closeCardEditor()` (editor de tarjeta compartido). |
| `store/export.ts` | Exportación y estampa de la bóveda. |

---

## 13. Backend Rust / Tauri (`src-tauri/`)

### 13.1 Módulos

`lib.rs` registra los comandos y aloja el watcher, SAF, imágenes, progreso y escritorio;
`snapshots.rs`, `metadata_cache.rs`, `repetition_index.rs`, `content_search.rs`,
`remote_image.rs`, `bibliography_lookup.rs` y `pdf/` son módulos publicados desde `lib.rs`.

### 13.2 Comandos `#[tauri::command]`

| Módulo | Comandos |
| :--- | :--- |
| `lib.rs` | `vault_sync_state`, `read_pages_cached`, `graph_links`, `pick_vault_root`, `load_vault`, `resolve_image_path`, `read_image_data`, `read_note_created_times`, `clear_review_progress`, `read_review_progress_all`, `write_review_progress`, `read_review_progress_year`, `clear_review_progress_scope`, `read_focus_log_all`, `write_focus_log`, `clear_focus_log`, `read_focus_log_year`, `clear_focus_log_scope`, `read_flashcard_decks`, `write_flashcard_decks`, `query_repetition_cards`, `read_page_revisions`, `export_page_text`, `pdf_list`, `save_image`, `save_dropped_image`, `delete_unused_attachments`, `find_backlinks`, `find_backlinks_page`, `delete_page`, `rename_page`, `desktop_install_kind`, `set_native_scrollbar_style`, `software_rendering_active`. |
| `snapshots.rs` | `get_snapshot_state`, `activate_snapshots`, `disable_snapshots`, `list_active_snapshot_notes`, `read_note_snapshots`. |
| `bibliography_lookup.rs` | `bibliography_lookup`. |
| `content_search.rs` | `search_content`. |
| `remote_image.rs` | `fetch_remote_image` (IP fijada y validación de URL; par de `sanitizeRemoteImageUrl`). |

### 13.3 Frontera TS

`src/tauri/commands.ts` expone `savePageCmd()`, `readPagesCachedCmd()`, `readNoteSnapshotsCmd()`,
`writePageRevisionsCmd()`, `deletePageCmd()`, `renamePageCmd()`, `findBacklinksCmd()`,
`findBacklinksPageCmd()`, `restoreSnapshotCmd()`, `readReviewProgressCmd()`,
`writeReviewProgressCmd()`, `readFocusLogCmd()`, `readFlashcardDecksCmd()`,
`queryRepetitionCardsCmd()`, `fetchRemoteImageCmd()`. Todos los `invoke` nuevos deberían pasar por
este módulo.

### 13.4 Configuración

`src-tauri/tauri.conf.json` (CSP, windows, plugins), `src-tauri/tauri.store.conf.json` (build de
store), `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/capabilities/` (ACL) y
`src-tauri/gen/android/` (Android). Cualquier cambio de permisos/CSP se revisa con la skill
`tauri-desktop`.

---

## 14. Aplicación Mobile (`src/mobile/`)

- `review-app.ts` → `mountMobileReviewApp()`: topbar común (`.mobile-header`), secciones
  (Inicio, Repaso, Páginas y diarios, Ajustes, Mazos…), tarjeta de repaso, calificación FSRS,
  editor de tarjeta y editor de oclusión responsive (`.mobile-occlusion-editor`).
- **Editor de oclusión Mobile**: réplica responsive **idéntica** al de Desktop. `review-app.ts`
  `openOcclusionEditor()` monta `src/mobile/occlusion-editor.ts` → `MobileOcclusionEditor` y lo
  guarda con `saveOcclusionEditor()`. Mismas clases `.image-occlusion-*`, mismos helpers compartidos
  (`appendOcclusionMasks`, `occlusionGroupFrames`, `occlusionHandleIndices`, `nextOcclusionGroupId`,
  `groupOcclusionRegions`, `ungroupOcclusionRegions`, `clampImageOcclusionRegion`,
  `assignOcclusionGroupIds`, `parseOcclusionMode`, `setOcclusionModeInContent`,
  `replaceImageOcclusionsInContent`, `occlusionFitScale`, `sanitizeHtml`). Capacidades completas:
  Seleccionar/Dibujar, forma rect/elipse/polígono (+finalizar/doble-clic), color, pista, modo
  `data-occlusion-mode`, `data-occlusion-group`/`data-occlusion-ungroup` con `cId`, escala 90/110 %,
  rotación ±15°, alinear, distribuir, marquee (incl. fuera de imagen), selección múltiple con ancla
  (Ctrl/Shift, Ctrl+A, `G`), movimiento conjunto, resize con 8 tiradores, historial
  Ctrl+Z/Ctrl+Shift+Z/Ctrl+Y/Supr (límite 60), marco envolvente, lista con borrado y
  `fitImageToViewport` + `occlusionFitScale`. Selectores con `migrateSelect`/`syncCustomSelect`.
  Paridad reforzada por `occlusion-editor-contract.ts` (`OCCLUSION_EDITOR_FEATURES`,
  `missingOcclusionEditorFeatures`); el test lee `review-app.ts` + `occlusion-editor.ts`.
  Estética responsive en `mobile.css`; **Mobile no carga `style.css`**.
- `resolveImageUrl()` usa `getWebAttachmentUrl()` en modo web; en Tauri/Android usa bytes→blob vía
  IPC. `findReviewCardTarget` con discriminador de grupo (ver §7.2).
- Recolector due-time con rechequeo de **30 s** (`appendDueCards`), paridad con Desktop.
- `notes-pagination.ts`: `NOTES_PER_PAGE`, `NOTES_RENDER_CHUNK`, `paginateNotes()`.
- `mobile.css`: ver §11.2. Cambios en la UI móvil se verifican con la skill `verificacion-manual` y
  `diseno-visual`.

---

## 15. Pruebas, benchmarks y verificación

- `npm test` → Vitest. Última verificación: **836 pruebas en 102 archivos** (2026-11-30), 3 tipos
  de tarjeta × 2 superficies en la matriz (§7.5).
- `npx tsc --noEmit`: strict, sin errores. `npm run build`: `tsc && vite build`.
- `cargo test --manifest-path src-tauri/Cargo.toml --lib --locked`: últimas 128 pruebas en verde
  (2026-11-30). `cargo fmt -- --check` limpio.
- `git diff --check` al cerrar cualquier fase; sin commit/push sin revisión del usuario.
- Pruebas Rust con `#[[test]]`: `lib.rs`, `metadata_cache.rs`, `pdf/engine.rs`, `pdf/storage.rs`,
  `perf_e2e_tests.rs`, `remote_image.rs`, `repetition_index.rs`, `bibliography_lookup.rs`.
- Benchmarks: `docs/BENCHMARK-2026-10-29.md`, `docs/BENCHMARK-FLASHCARDS-2026-11-29.md`.
- Bóveda aislada para pruebas en navegador: `http://localhost:1421`. Nunca sobrescribir
  `localStorage["sinnotas-vault-v4"]` sin permiso.

---

## 16. Build, CI, releases y empaquetado

- Scripts `package.json`: `dev`, `build`, `build:store`, `preview`, `test`, `test:watch`,
  `tauri`, `android:patch`, `android:icons`.
- Workflows en `.github/workflows/` (CI con Node ≥24 y toolchain Rust fijado por revisión).
- Fuentes de versión que deben coincidir con el tag `vX.Y.Z`: `package.json`,
  `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`,
  `src-tauri/Cargo.lock` (entrada `sin-notas`), `snapcraft.yaml`.
- `docs/RELEASE.md` y `docs/KEYSTORES.md` cubren publicación y firma de APK/binarios.

---

## 17. Documentación existente (índice)

Ver §0.4. En resumen: `README.md`, `docs/SinNotas.md`, `docs/GUIA-DE-USO.md`,
`docs/USER-GUIDE.md`, `docs/CHECKLIST-CONSOLIDADO.md`, `docs/CHECKLIST-RECOLECCION-DUE.md`,
`docs/RELEASE.md`, `docs/KEYSTORES.md`, benchmarks y `~/Descargas/Checklist-Fusion-2026-11-30.md`.

---

## 18. Índice funcionalidad → código (búsqueda rápida)

| Funcionalidad | Capas | Símbolos / archivos clave |
| :--- | :--- | :--- |
| Outliner, bullets, indentación | [E] | `tree-engine.ts` → `insertBlockAfter`, `indentBlocks`, `moveBlocksTo` |
| Markdown, tablas, matemáticas | [E] | `markdown.ts`, `markdown-table.ts`, `math.ts` |
| Pegado seguro | [E] | `paste-sanitizer.ts` → `sanitizePastedHtmlToMarkdown` |
| FSRS y vencimientos | [E][V][M] | `fsrs.ts` → `computeDueDate`, `FSRSEngine`; `fsrs-settings.ts`; `flashcards-manager.ts` → `isDue` |
| Tarjetas: scan, cola, calificación | [V][M] | `flashcards-manager.ts` → `scanPages`, `appendDueCards`, `rate`; `flashcard-loader.ts` |
| Recolector due-time 30 s | [V][M] | `appendDueCards`, `refreshDueFlashcardQueue`, `scheduleFlashcardDueRecheck` |
| Oclusión de imagen | [E][V][M] | `image-occlusion.ts` → `occlusionGroupKey`, `selectOcclusionMasks`, `occlusionFitScale`; `review-target.ts` |
| Editor de oclusión Desktop | [V] | `desktop.ts` → `openImageOcclusionEditor`, `renderImageOcclusionEditor`, `fitOcclusionImageToViewport` |
| Editor de oclusión Mobile | [M] | `review-app.ts` → `openOcclusionEditor`, `.mobile-occlusion-editor`; `occlusion-editor-contract.ts` |
| Borrado de marcadores | [E][V] | `flashcard-markers.ts` → `removeFlashcardMarkers`; `flashcard-maintenance.ts` → `runFlashcardMaintenance` |
| Índice derivado Fase 7 | [R][V][S] | `repetition_index.rs` → `query_repetition_cards`; `flashcard-index-contract.ts`, `flashcard-index-loader.ts`, `flashcard-index-store.ts` |
| Mazos | [S][V][M] | `flashcard-decks.ts` → `FlashcardDeckRepository`; `flashcard-decks.ts` (vistas); `.sinnotas/flashcards/decks.json` |
| Búsqueda de notas | [S] | `content-search.ts` → `ContentSearchIndex.search` |
| Buscadores/listas grandes | [V][M] | `virtual-list.ts` → `VirtualList`; paginación de retroenlaces/revisiones |
| Grafo / mapa conceptual | [V][R] | `graph-view.ts`, `graph-physics.ts`, `graph-settings.ts`, `graph_links` |
| PDF | [V][R] | `pdf-view.ts`, `src-tauri/src/pdf/`, `pdf_list`, `export_page_text` |
| Bibliografía | [V][R] | `bibliography.ts`, `bibliography-view.ts`, `bibliography_lookup` |
| Tareas / Kanban | [V][M] | `kanban-view.ts` → `KanbanManager`, `kanban-cleanup.ts` |
| Diarios | [V][M] | `journals-view.ts` → `renderJournalsView`, `localDateKey` |
| Pomodoro y cuentas | [V][M] | `pomodoro-beads.ts` → `buildPomodoroBeads`, `renderPomodoroBeads` |
| Actividad (quipu) | [V] | `review-heatmap.ts` → `buildReviewHeatmapQuipu` |
| i18n es/en/zh | [raíz] | `i18n.ts` → `translate`, `setLanguagePreference`; `i18n-coverage.test.ts` |
| Temas y CSS | [raíz][M] | `style.css` (Simple claro/oscuro), `mobile.css` (puente `--md-*`/`--ls-*`) |
| Selectores desplegables | [V][M] | `custom-select.ts` → `migrateSelect`, `syncCustomSelect` |
| Atajos y gamepad | [raíz] | `shortcuts.ts` → `matchesShortcut`; `gamepad.ts` → `GamepadListener` |
| Imágenes: resolver/guardar | [E][V][M][R] | `resolveImageUrl` (desktop/mobile), `web-attachments.ts`, `resolve_image_path`, `read_image_data`, `convertFileSrc` |
| Actualizador | [S] | `updater.ts` → `checkForUpdates`, `installAvailableUpdate`; `update-utils.ts` |
| Exportación | [S] | `export.ts` → `exportVaultAsMarkdownZip`, `printVaultAsPdf` |
| Snapshots / revisiones | [S][R] | `snapshots.rs` → `read_note_snapshots`; `store` de revisiones |

---

## 19. Glosario de formatos y convenciones

| Término | Significado |
| :--- | :--- |
| **Propiedad** | Línea `clave:: valor` dentro de un bullet. No es texto visible ni separador de tarjeta. |
| **`#card`** | Marca una tarjeta básica. |
| **`==texto==` / `{{c1::texto}}`** | Cloze estilo Anki. |
| **`image-occlusions::`** | Bloque con oclusiones; JSON de regiones con coordenadas 0..1 y `cId`. |
| **`occlusion-mode::`** | `hide-one` u `hide-all`. |
| **`cId`** | Identificador de grupo de oclusión; varias regiones comparten grupo = una tarjeta. |
| **`due-date::`** | Fecha ISO con ms; única verdad para `isDue()`. |
| **Epoch** | Versión de nota/firma usada por índices incrementales para decidir reindexado. |
| **Vault / bóveda** | Carpeta de notas Markdown con directorio interno `.sinnotas/`. |
| **SAF** | Storage Access Framework de Android para elegir la raíz de la bóveda. |
| **Chasqui / Fase 7** | Índice derivado de tarjetas y sus logs (`[chasqui]`; `[fase7]` obsoleto). |
| **Surface** | Desktop o Mobile (ver §0.3). |
