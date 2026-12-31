# Estructure — índice técnico de SinNotas

> **Índice técnico de referencia.** Responde «¿dónde está la pieza que hace que funcione cada cosa?».
> No modifica ni describe cambios en el código: es solo un mapa para llegar al archivo, símbolo,
> comando Rust o clave de almacenamiento exactos.
>
> **Versión del código indexada:** 0.9.1 (`package.json`). **Reconstruido:** 2026-12-14.
> **Actualizado:** 2026-12-23: hábitos, callouts, papelera de notas, plantilla del diario, pestañas de referencias, filtros inmutables y transiciones de tema.
> **Actualizado:** 2026-12-15: consolidación de `desktop.ts` / `review-app.ts` en módulos
> (ver «Consolidación 2026-12-15» al final).
> **Actualizado:** 2026-12-04: limpieza de código muerto (comandos IPC sin llamada,
> wrappers y helpers JSON legacy de tests; ver §13.2, §13.3 y §18); módulo compartido
> de la imagen semilla (`services/seed-image.ts`, ver §3.4, §3.5, §12 y §18),
> correcciones del editor de nota Mobile (ver §14 y §18), MIME de progreso SAF y
> borrado/renombrado de notas vía storage en Android (ver §5, §13.1 y §13.2), y
> gate de interacción de «Mostrar respuesta» y sincronización desde disco al volver a
> la app en Mobile (ver §14 y §18), y purga legacy restringida (ver §13.1 y §18).
> Para mantener este índice y las skills a punto con el código, ver
> `.agents/skills/mantenimiento-skills/references/SINCRONIZACION.md`.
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
| **Desktop** | Editor completo de la bóveda: outliner, 9 vistas, flashcards, ajustes, productividad. `document.documentElement.dataset.appMode = "desktop"`. | `src/desktop.ts` (vía `src/main.ts`) |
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
| `docs/RELEASE.md`, `docs/KEYSTORES.md` | Publicación y firma. | Release / APK. |
| `docs/BENCHMARK.md`, `docs/BENCHMARK-FLASHCARDS.md` | Rendimiento y caché. | Rendimiento. |

---

## 1. Arquitectura y arranque

### 1.1 Capas

```
index.html  — DOM maestro: 9 vistas + modales + menús contextuales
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
                    bóveda Markdown + .sinnotas/ (sin cachés derivadas: viven en datos de la app)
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
| `index.html` | Documento único: barra lateral con rail, pestañas de icono Recientes/Fijadas/Buscar y toggle en la esquina (`#btn-toggle-sidebar-corner`); la búsqueda omnibar vive en su propio panel (`#sidebar-search-panel`) con el desplegable de resultados dentro y scroll propio. `#btn-toggle-sidebar` sigue en la headbar para Mobile. Incluye panel de ajustes, 9 vistas (`#view-editor`, `#view-all-pages`, `#view-flashcards`, `#view-graph`, `#view-pdf`, `#view-bibliography`, `#view-kanban`, `#view-journals`, `#view-productivity`), 4 menús contextuales, modales y splash. La 9ª vista `#view-productivity` (`nav-productivity`, `ViewType` `"productivity"`, título + `#flashcard-review-tools`, botón `.nav-item` con icono de rayo junto a Ajustes, ambos al fondo del riel) aloja el antiguo Panel de productividad, que ya no vive dentro de `#view-flashcards`. |
| `src/main.ts` | `bootstrap()`: escribe `__APP_MODE__` en `dataset.appMode`, importa `app-mode`, decide superficie y carga dinámicamente `desktop` o `mobile/review-app`. |
| `src/app-mode.ts` | `resolveAppMode()`, `resolveSurfaceMode()`, `shouldUseMobileFullEditor()`, `readSurfaceRequest()`, `requestMobileMode()`, `requestDesktopMode()`. Claves `REVIEW_MODE_STORAGE_KEY`, `FULL_EDITOR_STORAGE_KEY`, `MOBILE_MODULES_KEY`. |
| `src/boot-invariants.ts` | `shouldRenderEditorOnBoot()`, `needsEditorHydration()`. |
| `src/splash.ts` | `hideAppSplash()`: oculta `#app-splash` con duración mínima y fade. |
| `src/surface-splash.ts` | `SurfaceSplash`: splash local de Ajustes/Flashcards mientras cargan (retardo 150 ms, mínimo visible 320 ms, sin bloquear interacción); distinto del splash de arranque. Test: `surface-splash.test.ts`. |
| `mobile/pomodoro-{ui,timer,transitions}.ts` (+ tests) | Pomodoro de Mobile descompuesto: `renderPomodoroUi()` pinta reloj/cuentas/fase/progreso (sin temporizadores), `PomodoroTimer` posee el intervalo de 1 s y el contador de heartbeat, y `phaseDurationSeconds()`/`nextBreakPhase()` deciden duración y descanso. |
| `mobile/focus-section.ts`, `focus-section.test.ts` | Sección «Enfoque y repasos» de Ajustes Mobile: `renderFocusSection(panel, host)` con métricas y 5 gráficas del año; `FocusSectionHost` aporta carga tolerante, comprobación de sección abierta, año, stats y repintado. |
| `mobile/settings-about.ts`, `settings-about.test.ts` | Sección «Acerca de» de Ajustes Mobile: `renderAboutSection(panel)` con versión, creador y licencia. |
| `mobile/mobile-icons.ts` | `MOBILE_ICONS`: todos los SVG propios de la superficie Mobile en `currentColor`. Extraído de `review-app.ts`. |
| `mobile/review-helpers.ts`, `review-helpers.test.ts` | Helpers puros de Mobile: `hexToHsl()`, `formatTaskDateKey()`, `errorMessage()`, `sameStringArray()`, `clonePages()` y `cloneOcclusionRegion()`. Extraídos de `review-app.ts`. |
| `src/mobile/android-safe-area.ts` | `installAndroidSafeArea()`, `applyAndroidSafeArea()` para Android con editor completo; `mobile/android-safe-area.test.ts` cubre el puente y el script `scripts/patch-android-safe-area.mjs` (marcador `SinNotasSafeArea v2`, sin `OnBackInvokedCallback`). `scripts/patch-android-documentfile.mjs` (test `mobile/android-fs-patch.test.ts`) añade `androidx.documentfile` al Gradle generado; ambos corren con `android:patch`. |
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
| `app-mode.ts`, `app-mode.test.ts` | Modos de app y preferencias de superficie (ver §1.2). |
| `desktop.ts` | Aplicación Desktop completa. Contiene las 9 vistas, ajustes, menús, atajos, editor de bloques, editor de oclusiones (`openImageOcclusionEditor`, `renderImageOcclusionEditor`, `fitOcclusionImageToViewport`), repaso (`selectOcclusionMasks`), Pomodoro, etc. Es un módulo grande: buscar siempre por símbolo. |
| `i18n.ts` | `translate()`, `currentLanguage()`, `preferredInterfaceLanguage()`, `setLanguagePreference()`, `onLanguageChange()`, `initializeLocalization()`. Idiomas: `es`, `en`, `zh`, `ko`, `hi` + preferencia `auto` (detecta el locale del sistema). Los diccionarios coreano/hindi viven en `i18n-ko.ts`/`i18n-hi.ts` y sus partes `i18n-ko.part1.ts`…`i18n-ko.part8.ts` (p. ej. `i18n-ko.part2.ts`, `i18n-ko.part3.ts`, `i18n-ko.part4.ts`, `i18n-ko.part5.ts`, `i18n-ko.part6.ts`) / `i18n-hi.part1.ts`…`i18n-hi.part8.ts` (p. ej. `i18n-hi.part2.ts`, `i18n-hi.part3.ts`, `i18n-hi.part4.ts`, `i18n-hi.part5.ts`, `i18n-hi.part6.ts`); una clave sin traducir cae al inglés. |
| `seed-vault-i18n.ts` + `seed-vault-{en,zh,ko,hi}.ts`, `seed-vault-types.ts` | Bóveda semilla por idioma: overrides por ids estables (`titles`/`blocks`/`summaries`) sobre `initialVaultPages`; `localizedSeedPages(language)` se usa al crear una bóveda nueva en Desktop y Mobile. |
| `types.ts` | `BlockNode`, `PageData`, `PageRevision`, `Flashcard`, `FlashcardType`, `OcclusionMode`, `ImageOcclusionRegion`, `KanbanStatus`, `KanbanTask`, `ViewType`, `Backlink`, `CursorState`, tipos de grafo, PDF y snapshots. |
| `typography.ts` | `FONT_SIZE_DEFINITIONS`, `readFontSizes()`, `writeFontSize()`, `applyFontSizes()`, `activeFontFamily()`, `mobileFontScale()`. |
| `shortcuts.ts` | `SHORTCUT_DEFINITIONS` (con `group`), `SHORTCUT_GROUPS` (`ShortcutGroup`: navegación, editor, bullets, flashcards, insertar), `EDITABLE_SHORTCUT_IDS`, `matchesShortcut()`, `assignBinding()`, `resetBinding()`, `loadCustomBindings()`. |
| `theme-transition.ts`, `theme-transition.test.ts` | `applyThemeChange()`: apaga las transiciones globales mientras se aplican `data-theme`/`data-accent` y usa View Transitions (crossfade de 180 ms) cuando el WebView las soporta. Lo usan `settings/appearance-panel.ts` y `mobile/appearance.ts`. |
| `gamepad.ts` | `GamepadListener`, `GamepadStateTracker`, `CONTROLLER_PRESETS`, `parseGamepadProfile()`, perfiles y bindings. |
| `periodic-elements.ts` / `periodic-elements.test.ts` | **Eliminado** (átomo de progreso removido en FASE 5); no existe. |
| `boot-invariants.ts`, `splash.ts`, `deck-title.ts` | Invariantes de arranque, splash, normalización de títulos de mazo (`splitDeckTitle`, `sanitizeDeckTitle`). |

### 2.2 `src/editor/`

| Archivo | Responsabilidad / símbolos |
| :--- | :--- |
| `tree-engine.ts` | Outliner: `generateId()`, `cloneTree()`, `findNodeLocation()`, `getFlatVisibleBlocks()`, `removeBlocks()`, `insertBlockAfter()`, `indentBlocks()`, `moveBlocksTo()`, `deleteOrMergeBlock()`, `toggleTaskStatus()`, `applyFormatting()`, `toggleCollapse()`. |
| `markdown.ts` | `renderMarkdownToHtml()`, `renderMarkdownTableToHtml()`, `renderInlineToSafeHtml()`, `sanitizeHtml()`, `stripCardTag()`, `isSystemPropertyLine()`, `stripSystemProperties()`, `stripReviewLogBlock()`. `stripSystemProperties()` también oculta el log de repasos. |
| `markdown-table.ts` | `findMarkdownTableRanges()`, `editMarkdownTable()`, `editMarkdownTableCell()`, `serializeMarkdownTable()`. |
| `fsrs.ts` | `defaultFSRSParams`, `FSRS7_WEIGHT_COUNT` (34), `computeDueDate()`, `FSRSEngine`, `DAY_MS`. |
| `fsrs-settings.ts` | `loadFSRSParameters()`, `saveFSRSParameters()`, `normalizeFSRSParameters()`, `parseLearningSteps()`, `formatLearningSteps()`. Clave `FSRS_SETTINGS_KEY`. |
| `scheduler.ts`, `scheduler.test.ts` | Intermediario estado↔motor: `decideSchedule()`, `decideAllSchedules()` (las cuatro calificaciones con una pasada), `interpretPreview()` (única traducción de la salida del motor) y `classifyQueue()` (intraday/interday/review; un paso que cruza la medianoche pasa a interday). Lo usan `FlashcardsManager.rate()` y `getRatingPreviews()`. Tabla C2 cubierta por tests. |
| `load-simulator.ts`, `load-simulator.test.ts` | Simulador de carga puro: `stabilityGrowth(R) = (81/19)·(R⁻²−1)`, `simulateReviewLoad()` con muestreo acotado (`LOAD_SIMULATION_SAMPLE`) y escalado a la bóveda; devuelve repasos, pico de pendientes y días por encima del límite. Panel en Ajustes › Repaso (`#btn-simulate-load`). |
| `flashcard-page-scope.ts`, `flashcard-page-scope.test.ts` | Filtro global de notas: `FlashcardPageScope` (`all`/`whitelist`/`blacklist`), `parsePageList()`, `readPageScopeSettings()`/`writePageScopeSettings()` (claves `sinnotas-flashcard-page-scope`, `-included-pages`, `-excluded-pages`). La UI de 3 estados vive en `settings/page-scope-panel.ts` y el filtro lo aplica `FlashcardsManager` (`setExcludedPages`, `setIncludedPages`) en Desktop y Mobile. |
| `image-occlusion.ts`, `image-occlusion.test.ts` | `parseImageOcclusions()`, `parseOcclusionMode()`, `setOcclusionModeInContent()`, `replaceImageOcclusionsInContent()`, `occlusionGroupKey()`, `selectOcclusionMasks()`, `assignOcclusionGroupIds()`, `occlusionFitScale()`, `appendOcclusionMasks()`, `occlusionGroupFrames()`, `groupOcclusionRegions()`, `ungroupOcclusionRegions()`. |
| `occlusion-editor-contract.ts` | `OCCLUSION_EDITOR_FEATURES`, `missingOcclusionEditorFeatures()`. Contrato compartido Desktop/Mobile. |
| `image-attachment.ts` | `parseImageAttachment()`, `buildAttachmentMarkdown()`, `resolveEditedAttachment()`, `isInlineImageSource()`. |
| `image-bytes.ts` | `detectRasterImageMime()`, `normalizeRasterImageFile()`. |
| `flashcard-markers.ts` | `splitBlockProperties()`, `isFlashcardBlockContent()`, `removeFlashcardMarkers()`, `BRACE_CLOZE_PATTERN`, `countBraceClozeDeletions()`. `splitBlockProperties()` saca el bloque de historial del texto visible y lo conserva como metadata para serializar. Única primitiva de borrado de marcadores; el contador de llaves lo comparten el manager y el índice derivado. |
| `flashcard-target.ts` | `resolveCardTargetIds()`. |
| `rating-keys.ts` | `DEFAULT_RATING_KEYS`, `normalizeRatingKeys()`. |
| `history.ts` | `DocumentHistory` (undo/redo de la nota). |
| `review-stats.ts` | Contrato del formato de stats de repaso (mensual o plano): `REVIEW_STATS_HEADER`, `parseReviewStats()`, `serializeReviewStats()`, `mergeReviewStats()`, `incrementReviewStats()`, `netReviewStats()` (neto global con `undone-target=a`), `filterReviewStatsScope()`. Contadores anónimos por fecha/dispositivo/hora; sin identidad de tarjeta. Tests `review-stats.test.ts`. |
| `review-ring.ts` | Modelo del ring de deshacer/rehacer (`ReviewRingFile`, versión JSON 2) y contrato de la caché local: `parseReviewRingJson()`, `serializeReviewRingJson()`, `emptyReviewRing()`, `mergeReviewRing()`, `appendReviewRing()`, `filterReviewRingScope()`, `purgeReviewRingCards()`. El texto `R3` de `.sinnotas/progress/review-ring.txt` se conserva solo para lectura/migración (`parseReviewRing`, `serializeReviewRing`, `REVIEW_RING_PATH`). `REVIEW_RING_LIMIT` = 10. Tests `review-ring.test.ts`. |
| `review-ring-cache.ts`, `review-ring-cache.test.ts` | Caché local del ring: `loadReviewRingCache()`, `saveReviewRingCache()`, `migrateLegacyReviewRing()` (importa una sola vez el ring antiguo si la caché no existe), `webReviewRingCacheKey()` (`sinnotas-review-ring-v2:<bóveda>`). En Tauri usa `read_review_ring_cache`/`write_review_ring_cache` sobre `app_data_dir()/review/<huella>/ring.json`; una caché corrupta se ignora sin bloquear el repaso. |
| `fsrs-snapshot-format.ts` | `serializeCompactSnapshot()`, `parseCompactSnapshot()`. Snapshot FSRS compacto (`card-s=…;due-date=…`) para el ring, sin texto de tarjeta. |
| `pomodoro-stats.ts` | Contrato de `.sinnotas/progress/focus/<YYYY>/<MM>.txt` (formato; fuente mensual): `parseFocusStats()`, `serializeFocusStats()`, `mergeFocusStats()`, `incrementFocusStats()`, `filterFocusStatsScope()`. Segundos, sesiones y 24 bins anónimos. |
| `pomodoro-state.ts` | Contrato del estado del Pomodoro: `PomodoroState`, `parsePomodoroState()`, `serializePomodoroState()`, `mergePomodoroState()`, `pomodoroProgress()`, `pomodoroRemainingSeconds()`, `formatPomodoroClock()` (reloj `HH:MM:SS` sin decimales, compartido por Desktop y Mobile), `normalizeStalePomodoroState()` y `normalizePomodoroStateForSave()` (repara un estado ilegible antes de escribirlo). En Tauri vive en la caché local (`app_data_dir()/pomodoro/<huella>/state.txt`, vía `read_pomodoro_state`/`write_pomodoro_state`) y en web en `localStorage`; `.sinnotas/progress/pomodoro-state.txt` solo se migra una vez. Heartbeat de 12 h y último escritor gana; un estado corrupto se ignora con aviso en vez de bloquear el Pomodoro. Tests `pomodoro-state.test.ts` (contrato y formato del reloj). |
| `escaped-fields.ts` | `escapeField()`, `unescapeField()`, `splitEscapedFields()`. Campos de texto delimitados sin JSON. |
| `progress-maintenance.ts` (`src/editor`) | F5 mantenimiento puro reusando `parse*`: `detectProgressCorruption`, `statusOf`, `repairProgressFile`, `ProgressFileStatus`, `ProgressFileKind`. |
| `progress-maintenance.ts` (`src/store`) | F5 orquestación `detectProgressProblems`, `repairProgressProblems`, `progressMaintenanceBackend`, `tauriProgressMaintenanceBackend`, `webProgressMaintenanceBackend`, `ProgressMaintenanceBackend`, backup + rollback. Comandos `listProgressFilesCmd`, `repairMonthlyStatsFileCmd`, `repairReviewRingFileCmd`. |
| `monthly-stats.ts` | `filterDaysByMonth(days, 'YYYY-MM')`: helper puro sin `fs` (los stores web filtran los meses con él). Tests `monthly-stats.test.ts`. |
| `html.ts`, `math.ts`, `url-safety.ts` | `escapeHtml()`, `renderMathToHtml()`, `sanitizeRemoteImageUrl()`, `isAllowedRemoteImageUrl()`, `resolveAllowedRemoteImageUrl()`. |
| `paste-sanitizer.ts`, `plain-text-paste.ts` | `sanitizePastedHtmlToMarkdown()`, `insertPlainTextAtSelection()`. |
| `block-text-splice.ts`, `block-text-splice.test.ts` | `spliceTextIntoBlockContent()`: splice de texto sobre el contenido visible de un bloque (ruta de paste de texto grande desde el evento `paste`). |
| `content-editable.ts`, `content-editable.test.ts` | Primitivas de edición `contenteditable` compartidas: `serializeEditorNode()`/`serializeEditorContent()` (Markdown desde el DOM), `getCaretOffset()`, `getRenderedCaretOffset()` y `setCaretOffset()`. Extraídas de `desktop.ts` para reutilizarlas en otras superficies. |
| `daily-template.ts`, `daily-template.test.ts` | Plantilla del diario como **nota** normal (bullets editables), independiente de `templates/`: `DAILY_TEMPLATE_FLAG_PROPERTY` (`daily-template`), `DAILY_TEMPLATE_TITLE`, `isDailyTemplatePage()`, `findDailyTemplatePage()`, `mergeFrontmatterLines()`, `habitFrontmatterLines()`, `expandTemplateText()` (`{{date}}`/`{{title}}`) y `applyDailyTemplateToJournal()` (clona bullets con ids nuevos y fusiona frontmatter). |
| `note-search.ts`, `note-scroll-nav.ts`, `scroll-restore.ts`, `scroll-restore.test.ts` | Búsqueda en bloques plegados, navegación de scroll, `isUserScrollKey()`, `scrollTopPreservingAnchor()`. |

### 2.3 `src/store/`

| Archivo | Responsabilidad / símbolos |
| :--- | :--- |
| `vault.ts` | `VaultStore`, `VaultVersionView`, `initialVaultPages`, `isSafVaultRoot()`, `isMetadataOnlyBoot()`. Caché LRU acotada (`MAX_LOADED_PAGES`). |
| `content-search.ts` | `ContentSearchIndex`, `collectTextBlocks()`, `buildSnippet()`, `locateMatch()`. |
| `epoch-guard.ts` | `isStaleMutation()`. |
| `flashcard-decks.ts` | Modelo y validación/normalización de mazos (`addFlashcardDeck()`, `deleteFlashcardDeck()`, `migrateLegacyFlashcardSelection()`, `serializeFlashcardDeckRecord()`/`parseFlashcardDeckRecord()`, fusión por `updatedAt`/lápidas). |
| `flashcard-deck-storage.ts` | `FlashcardDeckRepository` y `FLASHCARD_DECKS_INTERNAL_PATH`: un archivo por mazo en `.sinnotas/flashcards/decks.<id>.json` (el legacy `decks.json` es solo lectura y se fusiona al cargar). |
| `flashcard-index-store.ts` | `FlashcardIndexStore`, `entriesFromPage()` (índice derivado Fase 7). |
| `review-progress.ts` | `ReviewProgressStore`, `ReviewStatsRepository`, `ReviewRecordInput`, `ReviewProgressEvent`, `readReviewDeviceId`, `copySnapshot`, `persistReviewSnapshotTransition`. F4.2 `ReviewStatsRepository.saveStatsMonthly` (espejo mensual aditivo best-effort; no toca `saveStats`/rollback). F4: `load`, `record`, `takeUndo`, `commitUndo`, `takeRedo`, `commitRedo`, `canUndo`, `canRedo`, `getStatsCounters`, `readYearStats`, `clearScope`, `purgeCards`, `getRing`. Stats anónimas + ring de 10; no JSON legacy, no bloques Markdown, no migración. |
| `legacy-review-purge.ts` | `purgeLegacyReviewLogsOnce()`, `purgeLegacyReviewLogsWeb()`, `removeLegacyReviewLogBlock()`, `LEGACY_REVIEW_PURGE_FLAG`. Purga destructiva única `sinnotas-legacy-review-purged-v1`; no migración/backup. |
| `review-stats-web.ts` | Espejo web de la fuente mensual de repasos y del ring en `localStorage`: `loadReviewStatsWeb()`, `saveReviewStatsWeb()`, `loadReviewRingWeb()`, `saveReviewRingWeb()`, `clearReviewScopeWeb()`, `clearReviewStatsWeb()`, `purgeReviewRingCardsWeb()`, `webReviewStatsMonthlyKey()`, `webReviewMonthlyKeys()`, `setReviewStatsMonthlyWeb()`, `setReviewRingWeb()`. Tests `review-stats-web.test.ts` y `monthly-source.test.ts` (contrato Tauri con `year`/`month`). |
| `pomodoro.ts` | `PomodoroStore`: `PomodoroListener`, `loadPomodoro()`, `getPomodoroState()`, `startPomodoro()`, `pausePomodoro()`, `resumePomodoro()`, `resetPomodoro()`, `takePomodoroOwnership()`, `heartbeat()`, `recordFocusSeconds()`, `recordCompletedSession()`, `clearFocusScope()`, `subscribe()`; comandos Tauri o espejo web. F10: preferencia `FocusSaveMode` (`on-complete` por defecto / `continuous`), `FOCUS_SAVE_MODE_STORAGE_KEY`, `normalizeFocusSaveMode()`, `readFocusSaveMode()`, `shouldCommitFocusOnComplete()` y `FocusCommitTracker` (`add`/`onStart`/`onPause`/`onComplete`/`discard`/`pendingSeconds`) para decidir cuándo se escribe el foco; Desktop y Mobile delegan en él. Pruebas `pomodoro.test.ts`. |
| `pomodoro-web.ts` | Espejo web de la fuente mensual de foco y del estado del Pomodoro: `loadFocusStatsWeb()`, `saveFocusStatsWeb()`, `clearFocusScopeWeb()`, `webFocusStatsMonthlyKey()`, `webFocusMonthlyKeys()`, `setFocusStatsMonthlyWeb()`, `loadPomodoroStateWeb()`, `savePomodoroStateWeb()`. Tests `pomodoro-web.test.ts`. |
| F8.7 eliminados focus-log.ts y focus-log.test.ts; el foco usa pomodoro.ts + focus mensual. |
| `log-scope.ts`, `normalize-page.ts`, `pinned-frontmatter.ts`, `sidebar-selection.ts`, `sidebar-selection.test.ts`, `wikilinks.ts`, `export.ts` | Borrado por ámbito, normalización de notas, fijadas en frontmatter, selección de notas fijadas y recientes (`selectSidebarPages()`), wikilinks (`collectOutgoingLinks()`), exportación de una nota a texto plano (`serializePageAsPlainText()`). |

### 2.4 `src/views/`

| Archivo | Responsabilidad / símbolos |
| :--- | :--- |
| `flashcards-manager.ts` | `FlashcardsManager`: escaneo, cola, FSRS, oclusiones agrupadas, due-time. Ver §7. Su graduación con fechas simuladas en los 3 tipos de tarjeta se prueba en `flashcard-graduation.test.ts`. |
| `flashcard-loader.ts` | `FlashcardLoader` con lotes adaptativos y rendering diferido. |
| `flashcard-maintenance.ts` | `runFlashcardMaintenance()` por lotes con abort y progreso. |
| `flashcard-index-contract.ts` / `flashcard-index-loader.ts` / `flashcard-index-loader.test.ts` | Contrato y carga del índice derivado (ventanas, epochs); prueba la carga de una ventana y el escaneo único por nota. Ver §7.4. |
| `flashcard-decks.ts` | Árbol de mazos (`buildDeckTree()`, `flattenDeckRows()`, `searchDeckTree()`). |
| `flashcard-test-matrix.ts` | Matriz de pruebas de tarjetas: `CARD_VARIANTS`, `OCCLUSION_MODES`, `pageForVariant()`, `cardsForVariant()`, `TABLE_TEXT`, `tableCardsForVariant()` (tabla en un bullet hijo, 3 tipos de tarjeta × 2 superficies). |
| `review-target.ts` | `findReviewCardTarget()`, `locateReviewBlock()`, `reviewCardIdForBlock()`. F5.11: identidad derivada + huella; relocaliza por `cardFingerprint` si cambia `b-N`/título; no `card-id::`. Pruebas `review-target.test.ts`. |
| `image-source.ts` | `createImageBlobUrl()`, `imageUrlLoads()`, `decodeImageSource()`. |
| `virtual-list.ts` | `VirtualList<T>`, `computeVisibleRange()`. |
| `property-rows.ts`, `property-rows.test.ts` | Modelo de las filas gráficas de propiedades: `propertyRowsFromYaml()` (solo escalares de primer nivel; decodifica valores citados con `parseYamlScalar()` para no re-escapar comillas al guardar; acepta `ConfiguredPropertyTypes` para que el tipo declarado mande sobre la inferencia), `mergePropertyRowsIntoYaml()` (aplica filas conservando claves anidadas y citando valores), `isCheckboxValue()` (solo booleanos explícitos: `0`/`1` siguen siendo texto), `isCheckboxChecked()` (también acepta `1`/`0` de casillas antiguas), `checkboxValue()`. El panel del editor vive en `src/views/editor-shortcuts.ts` (`renderEditor` → «Propiedades», con `getPropertyTypes()` de `desktop.ts` para los hábitos) y en los diarios se abre desplegado; cubierto por `src/views/editor-shortcuts.test.ts`. |
| `leech.ts`, `leech.test.ts` | Sanguijuelas y suspensión: `normalizeLeechThreshold()`, `readLeechThreshold()`/`writeLeechThreshold()` (preferencia `sinnotas-flashcard-leech-threshold`), `deckLeechThreshold()`; `normalizeLeechAction()`, `readLeechAction()`/`writeLeechAction()` (`sinnotas-flashcard-leech-action`, `"notify"`/`"suspend"`), `deckLeechAction()`; `isLeechLapses()`, `isLeechFrontmatter()`/`isLeechPage()`, `markLeechFrontmatter()`/`clearLeechFrontmatter()`; `isSuspendedFrontmatter()`/`isSuspendedPage()`, `markSuspendedFrontmatter()`/`clearSuspendedFrontmatter()` (ambos toleran `:` y `::`), y suspensión por bullet `card-suspended::` (`isSuspendedBlock()`, `markSuspendedBlock()`, `clearSuspendedBlock()`). `FlashcardsManager` marca `card.leeched` y `card.suspended` al escanear; las suspendidas no entran en la cola y las sanguijuelas sí (con indicador). |
| `flashcard-limits.ts`, `flashcard-limits.test.ts` | Límites diarios de repaso: `FlashcardDeckLimits`, `normalizeDailyLimits()`, `readDailyLimits()`/`writeDailyLimits()` (preferencia `sinnotas-flashcard-daily-limits` para el mazo «Todos») y `deckDailyLimits()` (el mazo manda, si no hereda). Se aplican en `FlashcardsManager.applyPageFilter()` con `applyDailyLimits()`/`dailyLimitUsage()`; el uso del día se deriva de `last-reviewed`, sin contadores externos. |
| `page-links.ts`, `page-links.test.ts` | Columnas «Etiquetas / Enlaces entrantes / Enlaces salientes» de Todas las páginas: `pageTags()` (excluye `#card`, tope `PAGE_TAG_LIMIT`), `outgoingLinkTitles()` e `incomingLinksByTitle()` (índice inverso una vez por render). |
| `reference-slots.ts` | Ranura del panel de referencias: `createReferenceSlot(index, selectedTitle, host)` compone cabecera, buscador (`reference-note-picker.ts`) y cuerpo con los bloques (`reference-blocks.ts`). `ReferenceSlotHost` aporta páginas, títulos, idioma, rehidratación (`ensurePageLoaded`), render de bloques, visibilidad, quitar/seleccionar y recarga. |
| `reference-slot-titles.ts`, `reference-slot-titles.test.ts` | Títulos de las notas de referencia: `MAX_REFERENCE_NOTES` (10), `normalizeReferenceTitles()` (recorta, deduplica dejando la repetida como ranura vacía, conserva vacíos y acota), `readReferenceTitles()` (lista guardada, migración de la clave antigua, tolerante a JSON corrupto), `persistReferenceTitles()` y la pestaña activa `ReferenceActiveTab` (`parseReferenceActiveTab()`, `serializeReferenceActiveTab()`). Las ranuras se pintan como pestañas horizontales R1…Rn + Grafo desde `reference-pane.ts`; tests del panel en `reference-pane.test.ts` y `reference-slots.test.ts`. |
| `reference-blocks.ts` | Edición en línea de los bloques de una nota de referencia: `renderReferenceBlocks(nodes, container, page, host, depth)` pinta Markdown saneado y `mountReferenceBlockEditor()` edita con `content-editable.ts` y las operaciones de árbol (Enter/Tab/Backspace). `ReferenceBlocksHost` aporta `translate`, `scheduleSave`, `save`, `flushSaves` y `renderSlots`. |
| `reference-note-picker.ts`, `reference-note-picker.test.ts` | Buscador de notas de una ranura de referencia: `referencePageMatches(query, pages, displayTitle)` (tokens AND, plegado de mayúsculas/acentos, busca en título visible, título interno y ruta) y `createReferenceNotePicker({ pages, getPageByTitle, displayTitle, translate, language, excludeTitle, selectedTitle, actions, onSelect })`, con resultados por tandas (`REFERENCE_RESULTS_CHUNK`). |
| `tag-search.ts`, `tag-search.test.ts` | Etiquetas del omnibar para web y SAF: `TagSearchIndex` (incremental por `VaultVersionView`, igual que `ContentSearchIndex`) con `search(query, limit)` que agrupa por etiqueta plegada, cuenta una nota por etiqueta y ordena exacta → prefijo → resto, frecuencia y nombre. En Tauri local lo sirve Rust (`search_tags`). |
| `equation-catalog.ts`, `equation-model.ts`, `equation-parse.ts`, `equation-text.ts` (+ tests) | Editor gráfico de ecuaciones: `EQUATION_CATALOG` (símbolos y plantillas con huecos `#1..#n`), árbol de huecos (`insertEquationTemplate()`, `wrapActiveEquationSlot()`, `serializeEquation()` con `\htmlData` en preview, historial de 60), y texto (`wrapEquation()` respeta el parser `$…$`/`$$…$$`, `findEquationAtCaret()`, `insertEquationText()`). |
| `equation-editor.ts`, `equation-editor.test.ts` | Modal del editor de ecuaciones (`openEquationEditor()`): lienzo KaTeX clicable por `data-eqslot`, carrusel vertical de categorías con buscador, paleta acotada, campo LaTeX ampliable validado, modo En línea/Bloque persistido y recientes. Un clic normal coloca el cursor en el hueco; Shift+clic selecciona ítems para envolver. |
| `horizontal-scrollbar.ts`, `horizontal-scrollbar.test.ts` | Barra de scroll horizontal virtual: `installHorizontalScrollbar({ scroller, host, containerPercent, trackPercent, minThumb, label, placement })` y `horizontalThumbMetrics()` (geometría pura). Sustituye a la nativa en el Listado y en Todas las páginas; el carril ocupa el 25 % central y tiene nombre accesible. |
| `habit-charts.ts`, `habit-charts.test.ts`, `habits-view.ts` | Hábitos en Diarios: `renderHabitChart(kind, data, options)` dibuja SVG (`line`, `area`, `bar`, `stacked`, `month`, `pie`, `gauge`) desde `{ dates, series }`; `renderHabitsView(container, host)` pinta la sección editable (alta por propiedad YAML, objetivo, color, tipo, selector de gráfico, estadísticas y borrado) y abre el diario al pulsar un día del calendario. |
| `flashcard-explorer-format.ts`, `flashcard-explorer-format.test.ts` | Formato del Listado: `formatFlashcardDate()` (fecha corta+hora o «Sin registro»/«Fecha no válida»), `plainFlashcardPreview()` (texto plano saneado) y `flashcardSearchHaystack()` (texto normalizado de búsqueda). |
| `flashcard-filters.ts`, `flashcard-filters.test.ts` | Filtros del explorador de tarjetas: árbol de grupos AND/OR con hojas por estado (`state`: nueva/aprendizaje/joven/madura con umbral de 21 días), `suspended`, `leeched` y `due`; `matchesFlashcardFilter()`, `normalizeFlashcardFilterTree()`, `append/update/removeFlashcardFilterNode()`, topes de profundidad y nodos. La UI vive en `desktop.ts` y persiste en `sinnotas-flashcard-filter-tree`. |
| `query-suggestions.ts`, `query-suggestions.test.ts` | Autocompletado de `{{query …}}`: `queryTokenBeforeCaret()` detecta el token en curso y `buildQuerySuggestions()` ofrece claves/valores de propiedad y títulos sin cambiar la sintaxis (`prop:clave=valor`, `link:Título`). El menú vive en `desktop.ts` (`.query-autocomplete`, reutiliza los estilos de `.wikilink-autocomplete`) con su propio cuadro de búsqueda (`.query-autocomplete-search`), tope de 8 opciones y coincidencias por prefijo primero. Un bloque sin término muestra guía gráfica (`query-starters`: Título/Propiedad/Enlace) en vez de volcar la bóveda, y los resultados son incrementales (`QUERY_RESULT_PAGE_SIZE` + «Mostrar más»). |
| `all-pages-selection.ts`, `all-pages-selection.test.ts` | Selección múltiple de «Todas las páginas»: `togglePageSelection()`, `setVisiblePageSelection()`, `prunePageSelection()`; la columna de checkbox, el botón «Añadir propiedad (N)» y el diálogo por lotes viven en `all-pages-view.ts`. Las columnas de propiedad tienen tipo `AllPagesPropertyType` (`text`/`checklist`): la checklist pinta una casilla y escribe `yes`/`no` con `updateAllPagesYamlProperty()`. El filtro es un árbol booleano (`AllPagesFilterNode`): `matchesFilterTree()`, `updateFilterTree()`, `appendToFilterGroup()`, `removeFilterNode()`, `migrateLegacyFilters()`; las vistas guardadas viven en `savedViews`/`activeViewId`. |
| `callouts.ts`, `callouts.test.ts`, `callout-picker.ts` | Callouts de bloque: `CalloutDefinition`, `CALLOUT_ICONS` (20 iconos vectoriales 24×24), `CALLOUT_COLORS`, `BUILTIN_CALLOUTS`, `readCustomCallouts()`/`writeCustomCallouts()` (`sinnotas-callouts-v1`), `createCallout()`, `deleteCustomCallout()`, `parseCalloutProperties()`, `setCalloutOnBlock()` y `createCalloutIcon()`; `openCalloutPicker(host)` es el selector con alta (nombre, icono, color), borrado de personalizados y «Quitar callout». |
| `list-numbering.ts`, `list-numbering.test.ts` | Marcadores del outliner: `ListMarkerStyle` (`bullets`/`ordered`), `readListMarkerStyle()`/`writeListMarkerStyle()` (`LIST_MARKER_STORAGE_KEY`), `listLetter()` (a…z, aa…) y `listNumberingLabels()` (ruta jerárquica por bloque con ciclo número, número, letra, letra). `desktop.ts` la aplica tras cada render como `data-ordinal` del bullet. |
| `habits.ts`, `habits.test.ts` | Hábitos sobre propiedades YAML de los diarios: `HabitDefinition` (`key`, `kind`, `goal`, `color`, `chart`), `HabitChartKind`, `readHabits()`/`writeHabits()` (`sinnotas-habits-v1`), `createHabit()`, `frontmatterValue()`, `pageDateKey()`, `habitValue()`, `collectHabitSamples()` (serie continua por día con `null` en ausencia), `trimHabitSamples()` (recorta el gráfico al primer/último dato) y `habitStats()` (total, días activos, media solo sobre días con dato, racha actual y máxima). `HABIT_CHART_KINDS` incluye `stacked`. Los datos viven en el Markdown; la vista solo agrega. |
| `all-pages-view.ts`, `all-pages.ts`, `all-pages.test.ts`, `all-pages-columns-menu-layout.test.ts`, `all-pages-table-borders.test.ts`, `all-pages-view-config.ts`, `all-pages-view-config.test.ts`, `all-pages-properties.ts`, `all-pages-properties.test.ts`, `all-pages-properties-ui.ts`, `all-pages-properties-ui.test.ts`, `all-pages-property-index.ts`, `all-pages-property-index.test.ts`, `fase14-modules.test.ts` | Vista «Páginas» (antes «Todas las páginas»): `AllPagesSortKey` (`updated`/`title` + `property:<clave>`, orden `…-asc`/`…-desc`; propiedades creadas ordenables alfabéticamente pulsando la cabecera padre, ciclo `nextPropertySort()` apagado→A→Z→Z→A→apagado, `ALL_PAGES_PROPERTY_SORT_PREFIX`, `propertyKeyFromSortKey()`, `compareOptionalStrings()`, lo vacío al final), `AllPagesBuiltinColumnId`, `AllPagesColumnId`, `allPagesPropertyColumnId()`, `allPagesPropertyKeyFromColumnId()`, `reorderAllPagesPropertyColumns()` y `setAllPagesColumnVisibility()`; `createAllPagesPropertyCell()` y `updateAllPagesYamlProperty()` gestionan columnas YAML editables en celdas con sugerencias de valores reutilizables; `normalizeAllPagesYaml()` valida el bloque YAML completo del editor de propiedades de una nota (`ALL_PAGES_REGEX_MAX_PATTERN_LENGTH`, `ALL_PAGES_REGEX_MAX_TEXT_LENGTH` acotan los filtros regex). filtros AND/OR y creación de columnas con búsqueda de propiedades. `AllPagesPropertyIndex` (`all-pages-property-index.ts`) sirve las claves YAML con epochs de `VaultVersionView` sin hidratar notas; `propertyKeysOfPage()` extrae las claves de una nota; el selector de la propiedad en el diálogo de filtros es un buscador con tandas (`ALL_PAGES_PROPERTY_RESULTS_CHUNK`, «Mostrar más propiedades»), no un `<select>`. Barra superior compacta sin `background`, solo 2 botones junto al buscador corto, agrupados a la izquierda (`#all-pages-columns-button` ocultar columnas, `#all-pages-property-filter-button` filtrar; `justify-content:flex-start`, `gap:8px`, sin `margin-left:auto`); `.all-pages-columns-menu` se ancla con `left: 0` para abrirse hacia la derecha y no salirse del viewport; buscador `border-radius: var(--ma-radius-md)`; se eliminaron los 4 botones de filtros rápidos junto con `all-pages-filters.ts` y `all-pages-filters.test.ts` (sin consumidor en producción ni tests); sin `box-shadow` en `.all-pages-search input:focus/:active`. Los anchos los calcula `fittedAllPagesWidths()` (reparto inicial); tras el primer arrastre/tecla, `enablePreciseAllPagesWidths()` congela los anchos y `applyAllPagesColumnWidths()` fija `table.style.width` al total de columnas para que no haya rebote. Mínimos: título 48, fecha 56, acciones 40, `ALL_PAGES_PROPERTY_MIN_WIDTH` 48 y `ALL_PAGES_TITLE_FIT_MIN` 48 para el reparto inicial. Las celdas YAML sin valor van en blanco (`value || ""`) con `aria-label` «Editar valor». `style.css` pone divisoras de `--ls-table-border` (derivado del acento) entre filas/columnas con `border-collapse: collapse` + `border-spacing: 0` (líneas verticales continuas en intersecciones; sin `border-spacing` vertical), sin `border-radius` en las celdas y sin caja visible en `.all-pages-property-cell-input`. Filtros por propiedades inmutables de la nota: `BUILTIN_FILTER_PROPERTIES` (`$title`, `$path`, `$updated`, `$created`, `$tags`), `builtinFilterPropertyLabel()` y `filterPropertyValue()`; el operador `matches` aplica una regex compilada por `compileFilterRegex()` (flags `ium` con reintento legacy `im`, normalización NFC de patrón y texto, `FilterRegexErrorCode` `invalid`/`too-long` y tipo `CompiledFilterRegex`); `filterTreeRegexErrors()` indexa los errores por id de hoja para la validación en línea de la UI; los valores YAML se leen con `pagePropertyValue()` (plano para contains/equals) y `pagePropertyValueLines()` (con saltos de línea para regex), y en `$path` la regex prueba las variantes `/` y `\`; un patrón inválido sigue sin romper la tabla (la evaluación devuelve false). |
| `all-pages-filter-library.ts`, `all-pages-filter-library.test.ts` | Modelo v2 de filtros y vistas de «Páginas»: `AllPagesSavedFilter` (filtro nombrado independiente de las vistas) y `AllPagesSavedView` con `filter` (condiciones propias) + `filterIds` (referencias a filtros guardados que se combinan con AND). Operaciones puras: `createSavedFilter()`, `createSavedView()`, `renameSavedEntity()`, `updateSavedFilterTree()`, `updateSavedView()`, `duplicateSavedFilter()`, `duplicateSavedView()`, `moveEntity()` (↑/↓), `removeSavedFilterCascade()` (desvincula refs al borrar), `resolveViewFilterTree()` (árbol efectivo = propias + referencias; las huérfanas se ignoran y un grupo propio vacío no añade nodos), `detachFilterReference()` (copia la referencia a condiciones propias para «solo para esta vista»), `isSameFilterTree()`, y el borrador `FilterPanelDraft` con `draftFromView()`, `draftFromTemporary()`, `draftEffectiveTree()`, `draftToSavedView()` y `draftDiffersFromView()`. La clave histórica `sinnotas-all-pages-view-v1` conserva el nombre pero el payload sube a `ALL_PAGES_VIEW_VERSION` 2: `normalizeAllPagesViewConfig()` acepta versiones 1 y 2 y completa `savedFilters: []` y `filterIds: []`; las referencias desconocidas se descartan al normalizar. El diálogo `openPropertyFiltersDialog()` (en `all-pages-properties-ui.ts`) es maestro-detalle: barra lateral con listas de vistas y filtros guardados (cargar/borrar), nombre de filtro + guardar, «Guardar vista»/«Guardar como nueva», y editor con borrador local que solo escribe en el host al **Aplicar** (Cancelar/clic fuera/Escape descartan); muestra el error regex en línea, duplica/reordena condiciones y ante un filtro compartido por ≥2 vistas ofrece «Para todas las vistas» (`upsertSavedFilter`) o «Solo esta vista» (`copyFilterIntoActiveViewOnly`). El skin PNB del diálogo (superficies hundidas `--md-surface-container-*`, botones con `--pnb-fill`, grupo por superficie sin borde, layout responsive que pasa a una columna ≤820 px) vive en la capa final de `style.css` bajo `.all-pages-filters-modal`. |
| `graph-view.ts`, `graph-physics.ts`, `graph-settings.ts`, `graph-settings-ui.ts`, `graph-labels.ts`, `graph-neighborhood.ts` | Grafo y mapa conceptual. Ver §8. |
| `pdf-view.ts` | Lector PDF. Ver §9. |
| `bibliography-view.ts`, `bibliography.ts`, `bibliography-lookup.ts` | Bibliografía y búsqueda DOI/ISBN. Ver §9. |
| `kanban-view.ts`, `kanban-cleanup.ts`, `journals-view.ts` | Tareas y diarios. Ver §10. |
| `review-heatmap.ts`, `review-analytics.ts`, `stats-chart.ts`, `focus-analytics.ts` (`buildFocusAnalytics(days)` sobre `FocusStatsDay`; prueba `focus-analytics.test.ts`) | Actividad, quipu y estadísticas. `review-analytics.ts`: `buildReviewAnalyticsFromStats(counters, reference, year)`, `statsReferenceForYear`, `formatWeekday`, `formatHour`. `review-heatmap.ts`: `buildReviewHeatmapYearFromStats`, `reviewHeatmapCountsFromStats`, `buildReviewHeatmapQuipuFromMonths`. Pruebas: `review-analytics.test.ts`, `review-heatmap.test.ts`. |
| `pomodoro-beads.ts` | `buildPomodoroBeads()`, `renderPomodoroBeads()`, `beadPosition()`. |
| `pomodoro-headbar.ts` | `pomodoroHeadbarState()` → `idle` / `paused` / `complete` para el icono del Pomodoro en la topbar. |
| `card-mini-editor.ts`, `custom-select.ts`, `ui/*` | Mini-editor de tarjetas, selector personalizado y utilidades de UI. |

### 2.5 `src/mobile/`, `src/services/`, `src/tauri/`, `src/ui/`, `src/review/`, `src/settings/`

Ver §14 (Mobile), §12 (servicios) y §11 (UI). `review/card-editor.ts` exporta `configureCardEditor()` y
`closeCardEditor()` (editor de tarjeta compartido); `settings/shortcuts-ui.ts` exporta `renderShortcutModal()` (modal dinámico por secciones),
`renderShortcutSettings()` y `refreshShortcutModalBindings()`.

### 2.6 `src-tauri/src/`

| Archivo | Responsabilidad |
| :--- | :--- |
| `lib.rs` | Registro de comandos, watcher de la bóveda, SAF, imágenes, progreso, PDF y estado de escritorio. |
| `snapshots.rs` | Revisions/snapshots (`get_snapshot_state`, `activate_snapshots`, `read_note_snapshots`…). |
| `metadata_cache.rs` | Caché de metadatos y arranque (`is_metadata_only_boot`). |
| `src-tauri/examples/cache_benchmark.rs` | Benchmark de arranque frío/caliente de la caché de metadatos. |
| `repetition_index.rs` | Índice derivado de flashcards (Fase 7): `CardIndexEntry`, `card_id()`, `fingerprint()`, `entries_from_blocks()`. |
| `review_stats.rs` / `review_ring.rs` | Contratos de texto plano de repasos: stats anónimas y ring de 10. |
| `pomodoro_stats.rs` / `pomodoro_state.rs` | Contratos de texto plano de enfoque y estado del Pomodoro. |
| `obsolete_paths.rs` | Rutas internas de `.sinnotas/` en desuso (`OBSOLETE_PATHS`, `is_obsolete_path()`): historial antiguo, caché incremental, índice antiguo de tarjetas, stats planas y estado del ring/Pomodoro ya migrados. Las consume la limpieza de mantenimiento (`purge_obsolete_internal_paths`) y la validación de borrado. |
| `trash.rs` | Papelera de notas en datos de la app (`trash::trash_root`, retención `RETENTION_MS` de 7 días): `TrashEntry`, `keep_entry()`, `list_entries()`, `read_entry()`, `remove_entry()` y `purge_expired()`. `delete_page` guarda una copia antes de borrar y los comandos `list_trashed_notes`/`restore_trashed_note`/`delete_trashed_note`/`purge_trashed_notes` la gestionan. Vive fuera de la bóveda para no depender de SAF. |
| `legacy_review_purge.rs` | Purga única de bloques `SINNOTAS-REVIEW-LOG:v1` y JSON legacy (F3). |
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

**Tipos de tarjeta:** básica con `#card`, cloze con `==…==` (una tarjeta por bloque) o con `{{…}}`
(una tarjeta por eliminación, con hermanas que se entierran), oclusión de imagen.
El formato inline `Pregunta :: Respuesta` **ya no genera tarjeta**: `::` es solo separador de propiedades
(`src/editor/flashcard-markers.ts`).

### 3.3 Claves de `localStorage`

Agrupadas por funcionalidad (buscar la clave exacta con `grep -RIn '"sinnotas-' src`):

| Grupo | Claves |
| :--- | :--- |
| Bóveda y superficie | `sinnotas-vault-v4`, `sinnotas-vault-registry-v1`, `sinnotas-active-vault-root`, `sinnotas-active-vault-name`, `sinnotas-review-mode`, `sinnotas-mobile-full-mode`, `sinnotas-mobile-modules`, `sinnotas-review-device-id`. |
| Flashcards | `sinnotas-flashcard-decks-v1`, `sinnotas-flashcard-active-deck-v1`, `sinnotas-flashcard-pages`, `sinnotas-flashcard-review-order`, `sinnotas-flashcard-progress`, `sinnotas-flashcard-settings-section`, `sinnotas-flashcard-sort`, `sinnotas-flashcard-explorer-sort` (columna), `sinnotas-flashcard-explorer-sort-direction`, `sinnotas-flashcard-explorer-widths` (anchos de columna), `sinnotas-flashcard-heatmap-settings`, `sinnotas-repetition-index-v1`, teclas `sinnotas-flashcard-key-{again,hard,good,easy}`. |
| FSRS y mazos | `sinnotas-fsrs-settings`. |
| Progreso y foco (espejo local) | `sinnotas-review-stats-monthly-v1:<vault>:<YYYY-MM>`, `sinnotas-focus-stats-monthly-v1:<vault>:<YYYY-MM>`, `sinnotas-review-ring-v2:<vault>` (ring JSON local; v1 solo se lee para migrar), `sinnotas-pomodoro-state-v1`. |
| Tema y tipografía | `sinnotas-theme`, `sinnotas-visual` (clave heredada que el arranque limpia), `sinnotas-accent`, `sinnotas-font`, `sinnotas-system-font`, `sinnotas-font-size-*`, `sinnotas-font-defaults-version`, `sinnotas-page-width`, `sinnotas-glow-intensity`. |
| Vistas | `sinnotas-last-view`, `sinnotas-last-page-id`, `sinnotas-sidebar-collapsed`, `sinnotas-sidebar-width`, `sinnotas-sidebar-panel` (`recent` / `pinned` / `search`; el valor heredado `index` se migra a `pinned`), `sinnotas-settings-tab`, `sinnotas-all-pages-sort`, `sinnotas-all-pages-widths`, `sinnotas-all-pages-view-v1` (columnas y filtros de propiedades), `sinnotas-kanban-hide-completed`, `sinnotas-flashcard-filter-tree` (árbol de filtros del explorador de tarjetas), `sinnotas-journals-page`, `sinnotas-journals-page-size`, `sinnotas-graph-settings`, `sinnotas-graph-settings-v2`, `sinnotas-graph-node-colors`, `sinnotas-pdf-editor-split`, `sinnotas-pdf-editor-split-ratio`, `sinnotas-pdf-retention`, `sinnotas-split-view`, `sinnotas-split-open`, `sinnotas-split-reference-page(s)`, `sinnotas-split-reference-active`, `sinnotas-list-marker-style`, `sinnotas-reference-pane-width` (ancho arrastrable del panel de referencias), `sinnotas-equation-mode` (En línea/Bloque del editor de ecuaciones), `sinnotas-equation-recent` (últimos 12 símbolos usados). |
| Hábitos y callouts | `sinnotas-habits-v1`, `sinnotas-callouts-v1`. |
| Pomodoro / gamepad / i18n | `sinnotas-pomodoro-*` (F10: `sinnotas-pomodoro-focus-save-mode` = `on-complete` / `continuous`), `sinnotas-gamepad-*`, `sinnotas-language`, `sinnotas-custom-shortcuts`, `sinnotas-learning-mode`, `sinnotas-web-attachments`, `sinnotas-revisions-*`. |

### 3.4 Archivos en la bóveda

| Ruta | Contenido |
| :--- | :--- |
| `.sinnotas/` | Metadatos internos. `.sinnotas/flashcards/decks.<id>.json` (un archivo por mazo; `decks.json` legacy de solo lectura), `.sinnotas/documents/links.json`, `.sinnotas/chronos/` (config por nota), `.sinnotas/revisions/*.json` (snapshots). |
| `.sinnotas/progress/reviews/<YYYY>/<MM>.txt` | Fuente única de repasos: stats mensuales anónimas (se leen todas, se escribe solo el mes actual). El ring de deshacer/rehacer vive en la caché local (`app_data_dir()/review/<huella>/ring.json` o `localStorage` v2); `.sinnotas/progress/review-ring.txt` es legacy de migración. Purga única `sinnotas-legacy-review-purged-v1`. |
| `.sinnotas/progress/focus/<YYYY>/<MM>.txt` | Fuente única de foco: contadores mensuales anónimos. El estado del Pomodoro vive en la caché local (`app_data_dir()/pomodoro/<huella>/state.txt` o `localStorage` web); `.sinnotas/progress/pomodoro-state.txt` es legacy de migración. |
| `.sinnotas/repetition/cards-index.bin` | Índice derivado de tarjetas para el explorador virtualizado (Fase 7), generado en Rust. La app lo guarda ahora en el directorio de datos (fuera de la bóveda, por bóveda); esta ruta es la antigua y solo la usan herramientas de medición. |
| `app_data_dir()/metadata/<huella>/` (`.sinnotas_cache.bin` + `.sinnotas_cache_delta.log`) | Caché de metadatos y delta del watcher, fuera de la bóveda. Las copias antiguas en `.sinnotas/incremental/` o en la raíz de la bóveda se migran al cargarse. |
| `assets/seed-occlusion.png` | Imagen de la tarjeta de oclusión de las notas instaladas por defecto (`initialVaultPages`, cubierta por `seed-vault.test.ts`). Se siembra una sola vez desde `src/assets/seed-occlusion.png` con `services/seed-image.ts` → `SEED_IMAGE_URL` (import `?url`, con hash en producción) e `installSeedImage`; la llaman `ensureSeedImage` en `desktop.ts` y `ensureMobileSeedImage` en `review-app.ts`, con flag `sinnotas-seed-image-v1`. En web va a IndexedDB con `saveWebAttachmentAt`; en Tauri, a la bóveda con `save_image`. Test `seed-image.test.ts` y comprobación post-build `scripts/check-seed-image-asset.mjs` (en CI). |

### 3.5 Almacenamiento web

`src/services/web-attachments.ts` guarda imágenes en IndexedDB con claves `sinnotas-web-attachments`
y expone `isWebAttachmentSource()`, `saveWebAttachment()`, `saveWebAttachmentAt()`,
`getWebAttachmentUrl()`. La imagen semilla se descarga de `SEED_IMAGE_URL`
(`services/seed-image.ts`, import `?url` resuelto por Vite) antes de pasar por
`saveWebAttachmentAt`. En Tauri **no**
se usa esta ruta: `resolveImageUrl` (`src/desktop.ts`) solo llama a `getWebAttachmentUrl()` cuando
`!isTauri()`; en Desktop Linux lee bytes por `read_image_data` y crea una URL `blob:` para evitar
respuestas 403 de `asset:` en WebKitGTK. En los demás sistemas usa `resolve_image_path` +
`convertFileSrc`, con fallback a `read_image_data`.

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
  restaurar el scroll cuando el usuario está navegando con el teclado; `scrollTopPreservingAnchor()`
  compensa la posición del bullet activo al reconstruir el árbol.

---

## 5. `src/store/` — vault, búsqueda, mazos y progreso

- **`VaultStore`** (`vault.ts`): carga, guarda y sincroniza la bóveda con el watcher Rust. Mantiene
  caché LRU acotada (`MAX_LOADED_PAGES`) y `VaultVersionView` (`getStructural`, `getPageVersion`)
  para que los índices sepan si recrearse o reindexar solo las notas cambiadas.
  `renamePage()` cambia el título; `movePageToDirectory()` mueve la nota de carpeta (plantillas
  en `templates/`) conservando su archivo y enlaces.
- **`ContentSearchIndex`** (`content-search.ts`): `search(query, limit = 25)`. `update()` usa
  `VaultVersionView`: si cambia la estructura reconstruye; si no, reindexa solo notas con epoch
  distinto. **`TagSearchIndex`** (`views/tag-search.ts`) replica el patrón para las etiquetas del
  omnibar; en bóvedas locales de Tauri el índice vive en Rust (`search_tags`).
- **`FlashcardDeckRepository`** (`flashcard-deck-storage.ts`): gestiona los mazos en archivos independientes `.sinnotas/flashcards/decks.<id>.json`
  con validación, tombstones y migración legacy. `resolveFlashcardDeckPageTitles()` resuelve la
  selección de páginas, incluidos hijos.
- **`FlashcardIndexStore`** (`flashcard-index-store.ts` + `flashcard-index-store.test.ts`) + `views/flashcard-index-contract.ts`:
  índice derivado de tarjetas (`CARD_INDEX_SCHEMA_VERSION`, `cards-index.bin`) con ventanas de ids
  (`CardIdWindow`, `INDEX_WINDOW_LIMIT`) y epochs para consultas paginadas en Rust.
  `due` conserva fecha+minutos+ms (`due-date` `toISOString`, no solo `YYYY-MM-DD`); `due_before` = `due <= before`.
  `appendDueCards` no reañade no-vencidas con `includeAllCards`. `scheduleFlashcardDueRecheck`.
- **`ReviewProgressStore`** (`review-progress.ts`): stats anónimas + ring de 10;
  `getStatsCounters()`, `readYearStats()`, `clearScope()`, `purgeCards()`, `getRing()`.
- **Plantillas** (`views/templates.ts` + `template-picker.ts`): notas normales bajo `templates/`
  (fuera de `.sinnotas`). `isTemplatePage()`, `templateCollection()` (`template-collection` del
  frontmatter), `setTemplateCollection()`/`removeTemplateCollection()`, `listTemplatePages()`,
  `templateCollectionPath()`, `templateCollectionTree()` (`TemplateCollectionNode`: subcolecciones
  con totales), `renameCollectionValue()`, `deleteCollectionValue()` (borrar una colección no borra
  plantillas: las promueve) e `insertTemplateTree()` (clona el árbol, regenera ids y conserva la
  jerarquía: reemplaza un bullet vacío o inserta debajo). `openTemplatePicker()` (`TemplatePickerHost`)
  es el selector-gestor: agrupa por colección, renombra/borra colecciones, cambia la colección de una
  plantilla, la elimina o la inserta; se abre desde `/`, el menú de texto (`ctx-insert-template`) y
  el atajo `insertTemplate`.
- **`log-scope.ts`**: borrado por ámbito (día/mes/año/todo); el registro de foco ya vive en `pomodoro.ts` + focus mensual.
- **`export.ts`** + `export.test.ts`: `serializePageAsPlainText()` genera el texto plano de
  una nota (único consumidor: `desktop.ts`). No hay exportación global de la bóveda.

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
- **Analíticas**: `review-heatmap.ts` (`buildReviewHeatmapQuipuFromMonths()`:
  12 hilos, nudo rectangular por semana; el antiguo `buildReviewHeatmapSnake` no existe;
  `buildReviewHeatmapYearFromStats()` + `reviewHeatmapCountsFromStats()` leen stats mensuales sin el
  ring; `review-analytics.ts` `buildReviewAnalyticsFromStats()` + `statsReferenceForYear()`),
  `review-analytics.ts`, `focus-analytics.ts`, `stats-chart.ts` (`renderStatsChart()`).
- **`pomodoro-beads.ts`**: las 34 cuentas se generan por longitud de arco en una cápsula 220×58;
  virado escalonado de rojo→verde (enfoque), azul→verde (progresivo) y verde→rojo (descanso).

---

## 7. Flashcards y repaso espaciado — mapa transversal

### 7.1 `FlashcardsManager` (`src/views/flashcards-manager.ts`)

Métodos públicos principales: `scanPages(pages, countOnly?)`, `setDetectedCards()`,
`setIncludeAllCards()`, `restartWithAllCards()`, `refreshCard()`, `refreshCardSchedule()`,
`getCardStatsByPage()`, `countDueCards()`, `refreshDueQueue()`, `appendDueCards(now)`,
`resetReviewQueue()`, `getCardsCount()`, `getPendingCount()`, `getUniqueCardCount()`,
`getReviewedEntryCount()`, `getRepetitionCount()`, `getNewCount()`, `getLearningCount()`, `getReviewCount()`, `countCardsCheap()`, `rate()`, `reveal()`, `getRatingPreviews()`.

- **`scanPages()`** genera tarjetas con `includeAllCards`, filtro de páginas (`applyPageFilter()`),
  `dueCandidates()` y `countOnly` para conteos baratos.
- **Oclusión agrupada:** una tarjeta por `occlusionGroupKey`; `imageOcclusions` = regiones del grupo,
  `occlusionAllRegions` = todas, `occlusionMode` = modo persistido. `countCardsCheap()` usa
  `max(1, grupos)` para no contar de más.
- **Due-time:** `isDue(card, now)` privado; `due-date::` finita es la única verdad (precisión ms).
  `parseIsoMs()`, `syncNumericDates()` y `splitCardSource()` normalizan fechas y origen.
  `appendDueCards(now, learnAheadMs, { avoidConsecutive })` añade tarjetas vencidas sin duplicar pendientes ni reordenar; rota solo `added` para evitar consecutiva si hay alternativa; `reviewCards.length`
  puede inflarse por re-entradas y NO es total visible; `getPendingCount`, `getUniqueCardCount`,
  `getReviewedEntryCount`, `getRepetitionCount` separan pending/unique; `resetReviewQueue()`, `clearReviewQueue`, `getSessionRevision`, `sessionRevision`; `resetReviewQueue`
  reconstruye cola limpia sin tocar FSRS disco y conserva tarjeta/revelado si siguen en la cola; `refreshDueQueue()` reconstruye la cola. El orden «mixed» usa `mixedRank()`: un rango aleatorio estable por tarjeta y sesión, así reentrar en la vista no rebaraja. No `appendDueCards`
  durante `vaultSyncInFlight`/`diskSyncInFlight`/`historyActionInFlight`; `flashcardScanSeq`/`mobileScanSeq` + `shouldApply`; `FlashcardLoader.cancel` settle. `Flashcard.dueMs` / `lastReviewedMs` (numéricos, sincronizados en
  `syncNumericDates()`, `rate()` y `updateCardInSession()`) son la lectura rápida antes que
  `Date.parse`. En Desktop, `scheduleFlashcardDueRecheck()` / `refreshDueFlashcardQueue()`
  (en `desktop.ts`) rechequea con `setTimeout` al próximo vencimiento; `startFlashcardsSession`/`ensureFlashcardScan` awaitable; sync await; `flashcardLearnAheadMs` fijo en 0 (sin control en la UI; `delay - learnAhead`, `appendDueCards`). Mobile `scheduleDueRecheck`, `learnAheadMs`.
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
F6.4: `action: "reset"` recolecta `card.id` antes de borrar propiedades FSRS, devuelve
`resetCardIds` y llama `purgeCards` (`reviewProgress.purgeCards(ids)`); no toca stats mensuales.
Pruebas `src/views/flashcard-maintenance.test.ts`.

### 7.4 Índice derivado (Fase 7)

- Rust: `src-tauri/src/repetition_index.rs` → `CardIndexEntry`, `card_id()`,
  `fingerprint()`, `entries_from_blocks()`, `brace_cloze_count()`, `fingerprint_for_vault()`. Comando `query_repetition_cards`
  con `RepetitionQuery` y ventanas `CardIdWindow`. `card_count` cuenta grupos de oclusión o eliminaciones
  cloze `{{…}}` (esquema v4).
- Frontend: `views/flashcard-index-contract.ts` (`cardId()`, `contentFingerprint()`,
  `CARD_INDEX_SCHEMA_VERSION`, `CARD_INDEX_RELATIVE_PATH`), `flashcard-index-loader.ts`
  (`loadFlashcardsFromIndex()`), `store/flashcard-index-store.ts`.
- Logs con prefijo `[chasqui]` (`[fase7]` es obsoleto y no se emite); clave
  `sinnotas-repetition-index-v1`; archivo del índice derivado en el directorio de datos de la app (antiguo: `.sinnotas/repetition/cards-index.bin`).
  `notasEscaneadas` indica IDs de la ventana. Si el índice no sirve, hay fallback a `scanPages()`.

### 7.5 Matriz de pruebas

`src/views/flashcard-test-matrix.ts` define 3 tipos de tarjeta (`basic #card`, `cloze ==…==`,
`oclusión`) × 2 superficies (`style.css` Desktop, `mobile.css` Mobile), más variantes
`OCCLUSION_MODES`. Se usa desde `flashcard-image-layout.test.ts` y la amplían las skills
`calidad-pruebas` y `diseno-visual`.

`src/views/large-vault-smoke.test.ts` es el arnés de bóveda grande (5.000 notas): humo del
índice derivado y sus ventanas, búsqueda de contenido/etiquetas de la omnibar, filtro de Todas
las páginas, escaneo del manager, colecciones, conversión/desconversión de plantillas, inserción
jerárquica, numeración y exportación por lotes. Con `SINNOTAS_PERF_STRESS=1` simula 200 tarjetas
por nota (1.000.000) sobre el índice derivado. Presupuestos anti-cuadráticos, no benchmarks.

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
  Los mensajes de `setStatus()` pasan por `translate()` con el dato separado (`": " + errorMessage(error)`,
  sufijo de días); `pdf-view-status-i18n.test.ts` prohíbe literales crudos y `i18n-coverage.test.ts`
  vigila las 34 claves en es/en/zh.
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
- `views/pomodoro-beads.ts` y los controles del Pomodoro en `desktop.ts` / `review-app.ts`.
- `views/review-heatmap.ts` (quipu de actividad anual), `focus-analytics.ts`, `stats-chart.ts`.

---

## 11. Interfaz: internacionalización, temas, CSS y componentes

### 11.1 i18n

`src/i18n.ts`: `translate(key)`, `currentLanguage()`, `setLanguagePreference()`,
`onLanguageChange()`, `initializeLocalization()`. Idiomas `es`/`en`/`zh`/`ko`/`hi` y preferencia `auto`.
Los textos nuevos deben tener las tres traducciones (skill `traducciones-ui`); el test
`src/i18n-coverage.test.ts` vigila la cobertura. Atributos `data-i18n` en `index.html` y en el DOM
generado por `review-app.ts`.

### 11.2 Temas y CSS

- **Un único estilo visual: Simple**, con modo claro (`data-theme="light"`) y oscuro (sin el
  atributo, predeterminado). Se eliminaron `material-aero.css`, `theme-lino.css` y
  `theme-dracula.css`: sus tokens y componentes quedaron integrados en `src/style.css`.
  No existe `data-visual` ni `sinnotas-visual`; el arranque limpia la clave heredada.
- `src/style.css` es la hoja de Desktop: tokens `--ls-*` y `--md-*`, alturas
  `--ls-control-height-sm/md/lg` (32/40/46 px), `--ls-settings-tab-padding-y` (10 px, pestañas de
  la sidebar de Ajustes `#settings-overlay .settings-tab`) y los de la paleta de acento
  (`.accent-option`): `--ls-accent-option-radius` (`--ma-radius-md`, 8 px),
  `--ls-accent-option-inset` (0 px, el color llena el borde) y `--ls-accent-option-active-scale` (1,18); los del switch de tema
  (`#btn-theme-switch`, `index.html` → `desktop.ts setTheme()`): `--ls-theme-switch-width/height`,
  `--ls-theme-switch-thumb-size`, `--ls-theme-switch-radius` (`--ma-radius-md`),
  `--ls-theme-switch-inset`, `--ls-theme-switch-border-width` (2 px),
  `--ls-theme-switch-border-color` (acento al 70 %) y `--ls-theme-switch-border-active`;
  tipografía `--ls-font-size-control` =
  `calc(13px * var(--ls-font-scale, 1))`. Regla base `button { font: inherit; font-size: … }`.
- `src/mobile/mobile.css` es la **única** hoja de Mobile: no importa `style.css` ni hojas de tema.
  Define en `:root` un **puente** que deriva `--md-*` / `--ls-*` de `--mobile-*`
  (`--md-primary: var(--mobile-accent)`, `--md-outline-variant: var(--mobile-border)`, etc.).
  Si aparece un borde `0px none` en Mobile, sospecha de un token sin puente.
  Editor de nota (F6.2): `.mobile-page-editor`, `.mobile-page-block`, `.mobile-page-block-render`,
  `.mobile-page-block-input`, `.block-editor-raw` (textarea auto-grow, `overflow-y: hidden`),
  `.block-editor-rendered` (sin truncar, `word-break: break-word`), `.block-children` (sangría),
  `.block-bullet-handle` y el calendario portado `.journal-calendar*` (42 días, `has-journal`,
  `outside-month`, `is-today`). **Mobile no carga `style.css`**: cualquier clase que solo se
  defina en `style.css` (p. ej. `.block-image-preview-text`) queda sin estilo en Mobile.
- Otras hojas: `src/pdf.css`, `src/bibliography.css`.
- `--ls-settings-subtab-border-color` es el borde compartido por `.settings-subtabs` y sus pestañas inactivas (antes el contenedor usaba `--ls-border-subtle`, casi invisible). `--ls-settings-card-border-color` da el borde de `.sync-box` y los divisores entre filas del panel `about`, sin texto de descripción de la app.
- `.font-selector-grid` (Ajustes › Apariencia) coloca las 4 tipografías en una sola fila
  (`repeat(4, minmax(0,1fr))`; 2 columnas bajo 620 px); etiquetas cortas `Sans`, `Serif`, `Mono`,
  `Dyslexic` con entradas es/en/zh en `i18n.ts`.
- Componentes: `views/custom-select.ts` (`migrateSelect`/`syncCustomSelect`), `src/typography.ts`,
  `settings/shortcuts-ui.ts`, `ui/toast.ts` (`showToast()`), `ui/navigation-history.ts`.

---

## 12. Servicios y utilidades compartidas

| Servicio | Símbolos / rol |
| :--- | :--- |
| `services/updater.ts` | `checkForUpdates()`, `installAvailableUpdate()`, `detectInstallKind()`, `subscribeUpdateState()`. URL fija del manifiesto; soporta Desktop y Android. |
| `services/update-utils.ts` | `parseVersion()`, `compareVersions()`, `parseReleaseManifest()`, `isAllowedUpdateUrl()`, `bytesToHex()`. |
| `services/web-attachments.ts` | IndexedDB de imágenes en modo web (ver §3.5). `saveWebAttachmentAt(path, blob)` fija una ruta conocida para los archivos que acompañan a las notas semilla. |
| `services/seed-image.ts` | `SEED_IMAGE_URL` (import `?url` de `assets/seed-occlusion.png`), `SEED_IMAGE_FLAG`, `installSeedImage(options)` y constantes del attachment. Centraliza flag, guard de `p-flashcards`, rama Tauri/web, SAF y `try/catch` de las dos superficies; test `seed-image.test.ts`. |
| `tauri/commands.ts` | Wrappers tipados de `invoke` (ver §13.3). |
| `ui/toast.ts`, `ui/navigation-history.ts` | Notificaciones y historial de navegación. |
| `review/card-editor.ts` | `configureCardEditor()`, `closeCardEditor()` (editor de tarjeta compartido). |
| `store/export.ts` + `store/export.test.ts` | Texto plano de una nota (`serializePageAsPlainText`). |

---

## 13. Backend Rust / Tauri (`src-tauri/`)

### 13.1 Módulos

`lib.rs` registra los comandos y aloja el watcher, SAF, imágenes, progreso y escritorio;
`snapshots.rs`, `metadata_cache.rs`, `repetition_index.rs`, `content_search.rs`,
`remote_image.rs`, `bibliography_lookup.rs` y `pdf/` son módulos publicados desde `lib.rs`.
Los contratos de texto plano viven en `review_stats.rs`, `review_ring.rs`, `pomodoro_stats.rs`,
`pomodoro_state.rs` y `escaped_fields.rs`. La purga destructiva única vive en
`legacy_review_purge.rs` (su lista de borrado, `legacy_purge_deletion_paths()`, excluye
`LEGACY_REVIEWS_SHARD_DIR` para no llevarse los `.txt` mensuales vigentes). En `lib.rs`,
`progress_file_mime_type()` elige el MIME según la extensión del progreso (evita `.txt.json`
en SAF) y `note_ops_delegate_to_storage()` decide si `delete_page`/`rename_page` se delegan
al storage en bóvedas SAF.

### 13.2 Comandos `#[tauri::command]`

| Módulo | Comandos |
| :--- | :--- |
| `lib.rs` | `load_vault`, `vault_sync_state`, `read_pages_cached`, `search_content`, `search_tags`, `read_review_ring_cache`, `write_review_ring_cache`, `graph_links`, `pick_vault_root`, `list_system_fonts`, `resolve_image_path`, `read_image_data`, `read_note_created_times`, `save_page`, `read_review_stats`, `write_review_stats`, `read_review_ring`, `write_review_ring`, `clear_review_scope`, `purge_review_ring_cards`, `read_focus_stats`, `write_focus_stats`, `clear_focus_scope`, `read_pomodoro_state`, `write_pomodoro_state`, `purge_obsolete_internal_paths`, `purge_legacy_review_logs`, `read_flashcard_deck_files`, `write_flashcard_deck_file`, `query_repetition_cards`, `write_page_revisions`, `export_page_text`, `pdf_list`, `pdf_open`, `pdf_render_page`, `pdf_import`, `pdf_page_text`, `pdf_set_expiry`, `pdf_delete`, `pdf_save_capture`, `save_image`, `save_dropped_image`, `delete_unused_attachments`, `find_backlinks`, `find_backlinks_page`, `delete_page`, `list_trashed_notes`, `restore_trashed_note`, `delete_trashed_note`, `purge_trashed_notes`, `open_note_with_default_app`, `rename_page`, `save_android_apk`, `desktop_install_kind`, `set_native_scrollbar_style`, `software_rendering_active`. |
| `snapshots.rs` | `get_snapshot_state`, `activate_snapshots`, `disable_snapshots`, `list_active_snapshot_notes`, `read_note_snapshots`. |
| `bibliography_lookup.rs` | `bibliography_lookup`. |
| `content_search.rs` | `search_content`. |
| `remote_image.rs` | `fetch_remote_image` (IP fijada y validación de URL; par de `sanitizeRemoteImageUrl`). |

### 13.3 Frontera TS

`src/tauri/commands.ts` expone `savePageCmd()`, `readPagesCachedCmd()`, `readNoteSnapshotsCmd()`,
`writePageRevisionsCmd()`, `deletePageCmd()`, `renamePageCmd()`, `findBacklinksCmd()`,
`findBacklinksPageCmd()`, `restoreSnapshotCmd()`,
`readReviewStatsCmd()`, `writeReviewStatsCmd()`, `readReviewRingCmd()`, `writeReviewRingCmd()`,
`clearReviewScopeCmd()`, `clearReviewStatsScopeCmd()`, `purgeReviewRingCardsCmd()`, `listProgressFilesCmd()`, `repairMonthlyStatsFileCmd()`, `repairReviewRingFileCmd()`,
`readFocusStatsCmd()`, `writeFocusStatsCmd()`,
`clearFocusScopeCmd()`, `readPomodoroStateCmd()`, `writePomodoroStateCmd()`,
`purgeObsoleteInternalPathsCmd()`,
`purgeTrashedNotesCmd()`,
`purgeLegacyReviewLogsCmd()`, `LegacyReviewPurgeResult`,
`readFlashcardDecksCmd()`, `queryRepetitionCardsCmd()`, `fetchRemoteImageCmd()`.
Todos los `invoke` nuevos deberían pasar por este módulo.

### 13.4 Seguridad (hardening)
- **XSS**: `src/editor/markdown.ts` `renderMarkdownToHtml`, `renderInlineToSafeHtml`, `sanitizeHtml` (`DOMPurify` `MARKDOWN_SANITIZE_CONFIG`, `sanitizeStyleAttributeValue`, `FORBID_TAGS`, `ALLOW_UNKNOWN_PROTOCOLS=false`); `src/mobile/note-block-render.ts` `renderNoteBlockHtml`; `src/editor/paste-sanitizer.ts` `sanitizePastedHtmlToMarkdown`; `src/editor/math.ts` `renderMathToHtml` (`trust:false`); `src/security-innerhtml.test.ts` (`innerHTML` + `insertAdjacentHTML` + `outerHTML` + `setHTMLUnsafe`). No `csp:null`; `window.open(..., "noopener,noreferrer")`, `opener=null`.
- **FS/Tauri**: `resolve_vault_path`, `resolve_note_path`, `write_file_atomically`, `write_new_file`, `resolve_image_path`, `read_image_data`, `read_image_bytes_bounded`, `read_text_bounded`, `check_byte_limit`, `validate_image_file`. `opener`/`capabilities`, `scopeRedirects`, `updater`, `assetProtocol`. No `shell`.
- **Imágenes**: `validate_image_file`, `svg_has_active_content`; `read_image_data` rechaza `svg` activo; `<img>`. `fetch_remote_image` (`is_public_ip`, `resolve_validated`, `resolve_to_addrs`, `Policy::none`, `no_proxy`, `MAX_IMAGE_BYTES`, `content-type`, no redirects). `read_image_data`.
- **SAF Android**: `SafStorage::read_image` `open_file` + `Read::take(MAX_IMAGE_FILE_BYTES+1)` + `check_byte_limit`.
- **`read_image`**: `read_image_bytes_bounded`, `MAX_IMAGE_FILE_BYTES`. `FsStorage`. `SafStorage`.

### 13.5 Configuración

`src-tauri/tauri.conf.json` (CSP, windows, plugins), `src-tauri/tauri.store.conf.json` (build de
store), `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/capabilities/` (ACL) y
`src-tauri/gen/android/` (Android). Cualquier cambio de permisos/CSP se revisa con la skill
`tauri-desktop`.

---

## 14. Aplicación Mobile (`src/mobile/`)

- `review-app.ts` → `mountMobileReviewApp()`: topbar común (`.mobile-header`), secciones
  (`.mobile-sidebar` + `.mobile-sidebar-sections`; orden: Repaso, Ajustes, Pomodoro, Mazos, Aprendizaje, Páginas y diarios, Tareas, Enfoque y repasos, Retención, Acerca de; `Aprendizaje` `.mobile-learning-toggle[data-action="toggle-learning"]`), tarjeta de repaso, calificación FSRS,
  editor de tarjeta y editor de oclusión responsive (`.mobile-occlusion-editor`). Regresión del
  menú lateral: `src/mobile/sidebar-layout.test.ts` (diez secciones, sin `role="dialog"`, `aria-expanded`,
  una sola barra de scroll y breakpoints 480/720). F9 sustituye la prueba antigua drawer-layout.test por la nueva sidebar-layout.test.ts.
- **Repaso Mobile — gate de interacción (C4)**: `review-actions.ts` → `isReviewActionBlockedByBusy()`
   permite `menu`, `close-sidebar` y `reveal` mientras `busy` está activo; `bindEvents()` usa ese gate y
   `reveal()` ya no se bloquea por `busy` ni `historyActionInFlight` (es visual, sin I/O). `rate()`
   sigue marcando `busy` durante `savePage` + `reviewProgress.record()`. Test `mobile/review-actions.test.ts`.
- **Sincronización Mobile al volver de otra app (C5)**: `syncFromDiskIfIdle()` no recarga si hay
   `pageSheet` abierta o `vault.hasPendingWork()` (guardados diferidos/IPC); vierte los guardados
   con `flushPendingFileOperations()` antes de `loadVault`. `closePageEditor()` también vierte los
   cambios diferidos. `VaultStore.hasPendingWork()` expone ese estado. Test `mobile/disk-sync.test.ts`.
- **F9 sidebar**: `.mobile-shell` reparte sidebar y contenido; `openSidebar()`/`closeSidebar(fromHistory)` con
  `aria-expanded`, retorno de foco, **sin título «Inicio»**, **scrim siempre activo** (pulsar fuera cierra), **`popstate` + `history.pushState`** (botón atrás cierra; `history.back()` al cerrar); `openSidebarSection()`/`closeSidebarSection()`/`renderSidebarSection()`; `parkMountedSheets()` devuelve al scrim Ajustes/Mazos/Retención antes de vaciar `[data-section-view-body]` (si no, el editor se destruye y la sección cae en Repaso);
  tokens `--mobile-sidebar-width`, `--mobile-sidebar-scrim`; sidebar **siempre off-canvas oculta** (nunca
  rail de iconos), ancho completo `--mobile-sidebar-width` al pulsar, se muestra por botón, con scrim corto;
  sin `@media` 480/720 ni `isSidebarRail`. Fondo de `.mobile-sidebar` con `linear-gradient(180deg, color-mix(in srgb, var(--mobile-accent) 10%, var(--mobile-bg-elevated)), color-mix(in srgb, var(--mobile-accent) 5%, var(--mobile-bg)))` (sin `::before` ni filtros, cubre también el scroll); `.mobile-sidebar-action` `background: var(--mobile-bg-elevated)`, `border:1px solid var(--sidebar-tone)`, `opacity:1`. `src/mobile/tasks-layout.test.ts` cubre el
  contenedor `.mobile-sidebar-cleanup` en Tareas.
- **Pomodoro Mobile**: `.mobile-pomodoro-clock` mide `min(80vw, 100%)` en vertical y
  `clamp(340px, 55%, 520px)` en horizontal; las cuentas se recolocan con el ancho real
  (`layoutPomodoroBeads()` + `buildPomodoroBeads()`). Los seis controles usan `width: fit-content`,
  centrados en dos filas (una en horizontal), y los campos numéricos usan `field-sizing: content`
  con reserva `6ch` de fallback. Las opciones (contador progresivo, glow y sonido) forman una
  tarjeta con interruptores en vertical y tres tarjetas en fila en horizontal.
  `src/mobile/pomodoro-layout.test.ts` fija estas reglas.
- **Editor de nota Mobile (F6.2)**: `openSidebarSection()` / `renderSidebarSection()` montan la sección
  `pages` (`.mobile-pages-grid`) y el panel; `createNewPageNote()` crea notas con nombre único;
  `renderMobileJournalCalendar()` porta el calendario de diarios de Desktop (42 días, mes ±, hoy,
  `vault.createJournal()`); `openPageEditor()` / `closePageEditor()` gestionan el editor; el título
  es un único input en la cabecera y renombra al salir del campo o pulsar Enter; el cuerpo se guarda
  en vivo con `vault.scheduleSavePage()` (sin acciones Guardar/Cancelar). `renderNoteBlock()` /
  `renderNoteBlockTree()` pintan el outliner anidado con preview Markdown, imágenes, tablas y
  `{{query ...}}` (resultados de `runQuery()`); raw por bullet con `autoGrow()`, `replaceMobileNoteBlockText()`
  conserva las propiedades ocultas y Enter divide en el caret. `parseMobileNoteBlock()` quita también
  las propiedades (`image-occlusions::`, `occlusion-mode::`, …) del texto junto a la imagen para que
  no se pinten en la preview; `renderNoteBlockTree()` solo añade `block-children` en listas anidadas,
  así la guía de sangría (`border-left`) no aparece en la lista raíz. Tab/Shift+Tab indentan/desindentan
  con `indentBlock()` / `outdentBlock()`; Ctrl/Cmd+B/I/U/S usa `applyPageFormat()` para conservar el
  formato inline de Desktop sin una barra fija. **Ojo:** `openEditor()` es el editor de **tarjeta** (FSRS),
  no el de nota; `renderNotesList()` es el selector de mazos, no la sección `pages`.
  Render del editor: `src/mobile/note-block-render.ts` → `parseMobileNoteBlock()` prepara el raw
  (reconstruye `![alt](ruta)` desde los bloques `image` sin ensuciar la ruta) y separa el texto
  visible con `splitBlockProperties()`; `renderNoteBlockHtml()` reutiliza `renderMarkdownToHtml()`,
  `renderMarkdownTableToHtml()` y `runQuery()` (acepta `tag:`, `link:` y `prop:clave=valor` para propiedades YAML, incluidas checklist), convierte `#card` en `.editor-tag`, inserta saltos,
  resultados navegables y `<img data-image-source>` para imágenes inline. `renderNoteBlock()` usa
  un único `draw()` para el render inicial y el blur del raw, y `resolveImagesIn()` asigna la URL
  resuelta o marca `image-block-failed`. `renderNoteBlockTree()` reutiliza el `<ul>` del nivel para
  no duplicar sangría. En `mobile.css` (que no carga `style.css`) hay reglas propias para chips,
  wikilinks, imágenes, tablas, consultas y placeholder de bullet vacío. Pendiente de confirmar en
  Tauri/Android: carga real del blob
  de `assets/…` (el loader web de `dev/` omite la carpeta `assets/`).
- **Sección «Páginas y diarios» + «Acerca de» Mobile (M1–M13, ronda 2 2026-12-01)**: `renderDrawerSection("pages")`
  crea `.mobile-pages-actions` con «Nueva nota» + «Páginas» + «Calendario» (M1: `.mobile-pages-actions` `justify-content:center`,
  botones `flex:0 0 auto`, `min-height:var(--ls-control-height-sm,32px)`, `padding:6px 14px`,
  `font-size:var(--ls-font-size-control,13px)`; sobre `.mobile-primary`/`.mobile-secondary`). Boxes
  `.mobile-page-item` (M2) y buscador `.mobile-section-search` (M3) con `border-color:var(--ls-accent)`;
  `.mobile-page-item` `position:relative` con `.mobile-page-open` (abre nota) +
  `.mobile-page-delete` `position:absolute; top:8px; right:8px; border:0`, `x`, `aria-label` `Eliminar nota`;
  `confirmDeleteNote` diálogo propio `.mobile-editor-scrim.mobile-confirm-scrim` + `.mobile-editor.mobile-confirm-dialog`
  `role="dialog" aria-modal` (no `window.confirm`/`@tauri-apps/plugin-dialog`; estilo app como Desktop `app-dialog`;
  `Escape`/cancelar/scrim → false; `Cancelar` + `Eliminar nota` `mobile-danger`)
  (`¿Eliminar la nota?` + `Esta acción no se puede deshacer.`) → `vault.deletePage(page.id)`;
  `.mobile-page-delete z-index:1`;
  `this.pages=vault.getPages(); openDrawerSection("pages")`;
  `.mobile-section-search` `display:block; width:75%; margin:0 auto 8px` (centrado);
  buscador `translate("Buscar páginas...")`. **Calendario** `renderMobileJournalCalendar()`: M4 «Páginas» y
  «Calendario» son dos botones independientes `aria-pressed`, no toggle; al abrir calendario se oculta
  `.mobile-pages-container` (`hidden`, `.mobile-pages-container[hidden]{display:none}`) y solo se muestra el calendario;
  «Páginas» lo vuelve a mostrar sin alterar el botón «Calendario»; M5 al pulsar un día `vault.createJournal(dateKey)` +
  `openPageEditor(page)` (editor Mobile corregido, ronda 1); `.journal-calendar` (M6) `border-color:var(--ls-accent)`;
  botones `.journal-calendar-navigation .btn-icon` (M7) `box-shadow:none`, `background-color:transparent`,
  `border:1px solid var(--ls-accent)`, `color:var(--ls-accent)`. **Acerca de** `renderAboutSection()`:
  M11 sin párrafo de descripción (`.mobile-editor-hint`); M12 sin subcontenedor `.mobile-about-card`:
  las filas `.mobile-about-row` van directas en el contenedor «Acerca de» (`.mobile-section-view-body`);
  M13 `.mobile-about-row + .mobile-about-row` `margin-top:8px` + `border-top:1px solid var(--ls-settings-card-border-color)` +
  `padding-top:10px`. Mobile define `--ls-settings-card-border-color`
  (`color-mix(in srgb, var(--mobile-accent) 48%, var(--mobile-border))`) en su puente `:root`; réplica
  móvil de `#settings-overlay [data-settings-panel="about"] .sync-box .settings-row + .settings-row`.
  **M10 i18n Mobile**: `showToast(...)` envuelto en `translate()`, claves es/en/zh nuevas
  (`Buscar páginas...`, `bloques`, `Nota guardada`, `No se pudo guardar el mazo.`, `No se pudo guardar la tarea.`,
  `Tareas completadas borradas`, `Intervalo máximo en días`, `Ningún mazo ni nota coincide con la búsqueda.`,
  `Repasos por día de la semana`, `Duración actualizada.`, `páginas en la bóveda. El historial de snapshots se gestiona en Desktop.`);
  clave `SinNotas es un editor de notas jerárquico…` retirada (M11).
- **Bibliografía y hábitos en Mobile (2026-12-23):** `renderMobileBibliography()` pinta los recursos de bibliografía como tarjetas (`.mobile-bib-*`: portada o inicial, tipo, estado, valoración, progreso; una columna en vertical y varias en horizontal) y `renderMobileHabits()` dibuja bajo el calendario los charts de hábitos (`renderHabitChart`) con total, media y racha. Los botones Páginas / Calendario / Bibliografía alternan el panel visible.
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
   Zoom del preview por pinza de 2 dedos en `.image-occlusion-viewport`: `OCCLUSION_ZOOM_MIN`
   (1), `OCCLUSION_ZOOM_MAX` (4) y `clampZoom()` en
   `occlusion-editor.ts`; escala el `.image-occlusion-stage` sin tocar la sidebar.
   El paso de los botones de zoom del preview de escritorio vive en `views/occlusion-zoom.ts` (`OCCLUSION_ZOOM_STEP`).
  Estética responsive en `mobile.css`; **Mobile no carga `style.css`**.
- `resolveImageUrl()` usa `getWebAttachmentUrl()` en modo web; en Tauri/Android usa bytes→blob vía
  IPC. `findReviewCardTarget` con discriminador de grupo (ver §7.2).
- Recolector due-time con `scheduleDueRecheck` + `appendDueCards`, paridad con Desktop; `scheduleDueRecheck` tras persistir; sync reset; no `refreshCard` extra.
- `notes-pagination.ts`: `NOTES_PER_PAGE`, `NOTES_RENDER_CHUNK`, `paginateNotes()`.
- `mobile.css`: ver §11.2. Cambios en la UI móvil se verifican con `calidad-pruebas` (verificación manual,
  `references/VERIFICACION-MANUAL.md`) y `diseno-visual`. Tests de superficie: `src/mobile/page-tile-surface.test.ts`
  (la tarjeta `.mobile-page-item` conserva su degradado redondeado y `.mobile-page-open` no pinta recuadro).

---

## 15. Pruebas, benchmarks y verificación

- `npm test` → Vitest. Última verificación: **1843 pruebas en 253 archivos** (2026-12-23), 3 tipos
  de tarjeta × 2 superficies en la matriz (§7.5).
- `npx tsc --noEmit`: strict, sin errores. `npm run build`: `tsc && vite build`.
- `cargo test --manifest-path src-tauri/Cargo.toml --lib --locked`: últimas 172 pruebas en verde
  + 1 ignorada (2026-12-03; `cargo fmt --all`, `cargo clippy --locked -- -D warnings` verde). `cargo fmt --all -- --check` limpio.
- `git diff --check` al cerrar cualquier fase; sin commit/push sin revisión del usuario.
- Pruebas Rust con `#[[test]]`: `lib.rs`, `metadata_cache.rs`, `pdf/engine.rs`, `pdf/storage.rs`,
  `perf_e2e_tests.rs`, `remote_image.rs`, `repetition_index.rs`, `review_stats.rs`, `review_ring.rs`,
  `pomodoro_stats.rs`, `pomodoro_state.rs`, `obsolete_paths.rs`, `legacy_review_purge.rs`, `bibliography_lookup.rs`.
- Benchmarks: `docs/BENCHMARK.md`, `docs/BENCHMARK-FLASHCARDS.md`.
- Bóveda aislada para pruebas en navegador: `http://localhost:1421`. Nunca sobrescribir
  `localStorage["sinnotas-vault-v4"]` sin permiso.

---

## 16. Build, CI, releases y empaquetado

- Scripts `package.json`: `dev`, `build`, `build:store`, `preview`, `test`, `test:watch`,
  `tauri`, `android:patch`, `android:icons`.
- Workflows en `.github/workflows/` (CI con Node ≥24 y toolchain Rust fijado por revisión).
- Flatpak para Flathub: `packaging/flatpak/flathub/` (manifest desde fuente con GN y PDFium compilados) y workflow independiente `flatpak-source.yml`; App ID `io.github.wulflo.SinNotas`. El `.flatpak` de cada release se sigue generando desde el `.deb` en `packaging/flatpak/`.
- Fuentes de versión que deben coincidir con el tag `vX.Y.Z`: `package.json`,
  `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`,
  `src-tauri/Cargo.lock` (entrada `sin-notas`), `snapcraft.yaml`.
- `docs/RELEASE.md` y `docs/KEYSTORES.md` cubren publicación y firma de APK/binarios.

---

## 17. Documentación existente (índice)

Ver §0.4. En resumen: `README.md`, `docs/SinNotas.md`, `docs/GUIA-DE-USO.md`,
`docs/USER-GUIDE.md`, `docs/RELEASE.md`, `docs/KEYSTORES.md` y benchmarks.

---

## 18. Índice funcionalidad → código (búsqueda rápida)

| Funcionalidad | Capas | Símbolos / archivos clave |
| :--- | :--- | :--- |
| Outliner, bullets, indentación | [E] | `tree-engine.ts` → `insertBlockAfter`, `indentBlocks`, `moveBlocksTo` |
| Markdown, tablas, matemáticas | [E] | `markdown.ts`, `markdown-table.ts`, `math.ts` |
| Hábitos y plantilla del diario | [E][V] | `habits.ts` → `collectHabitSamples`, `trimHabitSamples`, `habitStats`; `habit-charts.ts` → `renderHabitChart`; `habits-view.ts` → `renderHabitsView`; `daily-template.ts` → `applyDailyTemplateToJournal`; `vault.ts` → `onJournalCreated` |
| Callouts | [E][V] | `callouts.ts` → `parseCalloutProperties`, `setCalloutOnBlock`; `callout-picker.ts` → `openCalloutPicker`; `block-render.ts` → `renderBlockNode` |
| Papelera de notas | [S][R] | `trash.rs` → `keep_entry`, `list_entries`, `purge_expired`; `maintenance-panel.ts` → `renderTrash` e `invoke("list_trashed_notes"/"restore_trashed_note"/"delete_trashed_note")`; `commands.ts` → `purgeTrashedNotesCmd` |
| Transición de tema/acento | [raíz] | `theme-transition.ts` → `applyThemeChange` |
| Bullet con tabla y bloques `{{query}}` | [E][V][M] | `desktop.ts` → `syncBlockTableAlignment()` (añade `.block-row.has-table`); `flashcards-manager.ts` → `formatChildAnswerList()` marca `.flashcard-table-item` (básica/cloze/oclusión); `style.css` → `.block-row.has-table`, `.query-result-container` (`width:fit-content`, borde `--ls-accent`); `mobile.css` → viñeta `::before` con `left:-0.9em` (alineada con el marcador nativo) y tablas con `margin-left:0` (no centradas). Matriz en `flashcard-test-matrix.ts` → `tableCardsForVariant()` |
| Pegado seguro | [E] | `paste-sanitizer.ts` → `sanitizePastedHtmlToMarkdown` |
| FSRS y vencimientos | [E][V][M] | `fsrs.ts` → `computeDueDate`, `FSRSEngine`; `fsrs-settings.ts`; `flashcards-manager.ts` → `isDue` |
| Historial de repasos | [E][S] | fuente mensual `.sinnotas/progress/reviews/<YYYY>/<MM>.txt` + ring `review-ring.txt`; `review-progress.ts` → `ReviewProgressStore`. Purga única `legacy-review-purge.ts` / `legacy_review_purge.rs` (solo los cuatro archivos legacy declarados; nunca el padre `reviews/` de los `.txt` mensuales). No JSON, no `SINNOTAS-REVIEW-LOG`, no migración. No plano, no espejo. Ring de 10. `.sinnotas/progress/focus|reviews/<YYYY>/<MM>.txt` (`monthly-stats.ts`, `loadFocusStatsMonthlyCmd`, `loadReviewStatsMonthlyCmd`, `load_focus_stats_monthly`, `load_review_stats_monthly`). |
| Tarjetas: scan, cola, calificación | [V][M] | `flashcards-manager.ts` → `scanPages`, `appendDueCards`, `rate`; `flashcard-loader.ts` |
| Recolector due-time | [V][M] | `appendDueCards`, `refreshDueFlashcardQueue`, `scheduleFlashcardDueRecheck`, `scheduleDueRecheck` |
| «Mostrar respuesta» en Mobile | [M] | `review-actions.ts` → `isReviewActionBlockedByBusy` (revelar permitido con `busy`); `review-app.ts` → `bindEvents`, `reveal`; `mobile/review-actions.test.ts` |
| Sincronización Mobile desde disco | [M][S] | `review-app.ts` → `syncFromDiskIfIdle`, `closePageEditor`; `vault.ts` → `hasPendingWork`, `flushPendingFileOperations`; `mobile/disk-sync.test.ts` |
| Oclusión de imagen | [E][V][M] | `image-occlusion.ts` → `occlusionGroupKey`, `selectOcclusionMasks`, `occlusionFitScale`; `review-target.ts` |
| Imagen semilla (arranque) | [S][M][R] | `services/seed-image.ts` → `SEED_IMAGE_URL`, `installSeedImage`, flag `sinnotas-seed-image-v1`; `desktop.ts` → `ensureSeedImage`, `review-app.ts` → `ensureMobileSeedImage`; test `seed-image.test.ts` y `scripts/check-seed-image-asset.mjs` en CI |
| Editor de oclusión Desktop | [V] | `desktop.ts` → `openImageOcclusionEditor`, `renderImageOcclusionEditor`, `fitOcclusionImageToViewport` |
| Editor de oclusión Mobile | [M] | `review-app.ts` → `openOcclusionEditor`, `.mobile-occlusion-editor`; `occlusion-editor-contract.ts` |
| Editor de nota Mobile (Páginas y diarios) | [M] | `review-app.ts` → `renderDrawerSection`, `createNewPageNote`, `openPageEditor`, `renderNoteBlock`, `renderNoteBlockTree`, `addBlockAfterBlock`, `applyPageFormat`, `renameCurrentPage`; `note-block-render.ts` + `note-block-render.test.ts` → `renderNoteBlockHtml`, `replaceMobileNoteBlockText`, ocultación del log de repasos; `markdown.ts` → `renderMarkdownTableToHtml`; `mobile.css` → `.mobile-page-editor` |
| Diarios en Mobile | [M] | `review-app.ts` → `renderMobileJournalCalendar`, `localDateKey`; `mobile.css` → `.journal-calendar*` |
| Imágenes en editor de nota Mobile | [M] | `review-app.ts` → `renderNoteBlock` (`block.type === "image"`), `resolveImageUrl`; `note-block-render.ts` → `parseMobileNoteBlock` (oculta propiedades del texto junto a la imagen); `renderNoteBlockTree` → `block-children` solo en listas anidadas; `style.css` → `.block-image-preview-text` (no cargada en Mobile) |
| Borrado de marcadores | [E][V] | `flashcard-markers.ts` → `removeFlashcardMarkers`; `flashcard-maintenance.ts` → `runFlashcardMaintenance` |
| Índice derivado Fase 7 | [R][V][S] | `repetition_index.rs` → `query_repetition_cards`; `flashcard-index-contract.ts`, `flashcard-index-loader.ts`, `flashcard-index-store.ts` |
| Mazos | [S][V][M] | `flashcard-decks.ts` / `flashcard-deck-storage.ts` → `FlashcardDeckRepository`; `flashcard-decks.ts` (vistas); `.sinnotas/flashcards/decks.<id>.json` (legacy `decks.json` de solo lectura) |
| Editor gráfico de ecuaciones | [E] | `src/views/equation-editor.ts` → `openEquationEditor()`; `src/editor/equation-catalog.ts` (paleta), `equation-model.ts` (árbol de huecos) y `equation-text.ts` (`wrapEquation`, `findEquationAtCaret`, `insertEquationText`). Entrada: `#ctx-text-equation` del menú contextual de bullet; claves `sinnotas-equation-mode` / `sinnotas-equation-recent`. |
| Búsqueda de notas | [S] | `content-search.ts` → `ContentSearchIndex.search` |
| Buscador de propiedades en filtros | [V] | `all-pages-property-index.ts` → `AllPagesPropertyIndex.update` (epochs); `all-pages-properties-ui.ts` → `makePropertyPicker` (tandas de 20 con `fold()`); `.all-pages-property-picker-*` en `style.css` |
| Buscadores/listas grandes | [V][M] | `virtual-list.ts` → `VirtualList`; paginación de retroenlaces/revisiones |
| Grafo / mapa conceptual | [V][R] | `graph-view.ts`, `graph-physics.ts`, `graph-settings.ts`, `graph_links` |
| PDF | [V][R] | `pdf-view.ts`, `src-tauri/src/pdf/`, `pdf_list`, `export_page_text` |
| Bibliografía | [V][R] | `bibliography.ts`, `bibliography-view.ts`, `bibliography_lookup` |
| Tareas / Kanban | [V][M] | `kanban-view.ts` → `KanbanManager`, `kanban-cleanup.ts` |
| Diarios | [V][M] | `journals-view.ts` → `renderJournalsView`, `localDateKey`; `review-app.ts` → `renderMobileJournalCalendar` |
| Pomodoro y cuentas | [V][M] | `pomodoro-beads.ts` → `buildPomodoroBeads`, `renderPomodoroBeads`; icono de la topbar en `pomodoro-headbar.ts` → `pomodoroHeadbarState`; guardado de foco en `pomodoro.ts` → `FocusCommitTracker`, `readFocusSaveMode` (F10) |
| Actividad (quipu) | [V] | `review-heatmap.ts` → `buildReviewHeatmapQuipuFromMonths` |
| i18n es/en/zh/ko/hi | [raíz] | `i18n.ts` → `translate`, `setLanguagePreference`; `i18n-{ko,hi}.ts`; `i18n-coverage.test.ts` |
| Temas y CSS | [raíz][M] | `style.css` (Simple claro/oscuro), `mobile.css` (puente `--md-*`/`--ls-*`) |
| Selectores desplegables | [V][M] | `custom-select.ts` → `migrateSelect`, `syncCustomSelect` |
| Atajos y gamepad | [raíz] | `shortcuts.ts` → `matchesShortcut`; `gamepad.ts` → `GamepadListener` |
| Imágenes: resolver/guardar | [E][V][M][R] | `resolveImageUrl` (desktop/mobile), `web-attachments.ts`, `resolve_image_path`, `read_image_data`, `convertFileSrc` |
| Actualizador | [S] | `updater.ts` → `checkForUpdates`, `installAvailableUpdate`; `update-utils.ts` |
| Exportación | [S] | `export.ts` → `serializePageAsPlainText` |
| Snapshots / revisiones | [S][R] | `snapshots.rs` → `read_note_snapshots`; `store` de revisiones |

---

## 19. Glosario de formatos y convenciones

| Término | Significado |
| :--- | :--- |
| **Propiedad** | Línea `clave:: valor` dentro de un bullet. No es texto visible ni separador de tarjeta. |
| **`#card`** | Marca una tarjeta básica. |
| **`==texto==` / `{{c1::texto}}`** | Cloze. |
| **`image-occlusions::`** | Bloque con oclusiones; JSON de regiones con coordenadas 0..1 y `cId`. |
| **`occlusion-mode::`** | `hide-one` u `hide-all`. |
| **`cId`** | Identificador de grupo de oclusión; varias regiones comparten grupo = una tarjeta. |
| **`due-date::`** | Fecha ISO con ms; única verdad para `isDue()`. |
| **Epoch** | Versión de nota/firma usada por índices incrementales para decidir reindexado. |
| **Vault / bóveda** | Carpeta de notas Markdown con directorio interno `.sinnotas/`. |
| **SAF** | Storage Access Framework de Android para elegir la raíz de la bóveda. |
| **Chasqui / Fase 7** | Índice derivado de tarjetas y sus logs (`[chasqui]`; `[fase7]` obsoleto). |
| **Surface** | Desktop o Mobile (ver §0.3). |

## Consolidación 2026-12-15

Módulos extraídos de `desktop.ts` / `review-app.ts` durante la fase de consolidación.

### Editor

| Archivo | Responsabilidad |
| :--- | :--- |
| `content-editable.ts`, `content-editable.test.ts` | Serialización Markdown del DOM y caret: `serializeEditorNode/Content`, `getCaretOffset`, `getRenderedCaretOffset`, `setCaretOffset`, `setVisibleBlockContent`, `createTextRange`, `selectEditorRange`. |
| `local-date.ts`, `local-date.test.ts` | `localDateKey(date?)`: fecha local `YYYY-MM-DD` compartida por Desktop y Mobile. |
| `markdown-table.ts`, `markdown-table.test.ts` | Formato del texto de una celda de tabla: `TableFormatAction` (bold, italic, underline, strike, code, clear, cloze) y `formatTableCellValue(value, format, start, end)` acotado al contenido; cloze envuelve en `==` y garantiza `#card`. |
| `table-toolbar.ts`, `table-toolbar.test.ts` | Barra de herramientas de la tabla Markdown: `TableToolbarHost` y `createTableToolbar(table, host)` con botones agrupados de insertar/mover/borrar fila y columna. |
| `table-cells.ts`, `table-cells.test.ts` | Edición de celdas de tabla: `configureTableCells(host)`, `selectTableCell`, `applyTableEditToBlockTable`, `formatSelectedTableCell`, `saveTableChanges` e `installTableInteraction` (arrastre de filas/columnas). |
| `occlusion-editor-contract.test.ts` | Prueba del contrato de capacidades del editor de oclusión compartido entre Desktop y Mobile (`OCCLUSION_EDITOR_FEATURES`). |

### UI

| Archivo | Responsabilidad |
| :--- | :--- |
| `ui/display-menu.ts`, `display-menu.test.ts` | `openDisplayMenu`, `closeDisplayMenu`, `motionDuration`, `replayAnimation`, `MENU_CLOSE_MS`/`OVERLAY_CLOSE_MS`. |
| `ui/context-submenu.ts`, `context-submenu.test.ts` | Submenús de los menús contextuales: abrir/cerrar, posicionar y cablear hover/clic/teclado. |
| `ui/context-menus.ts`, `context-menus.test.ts` | Menús contextuales del editor (texto, bullet y sidebar): `configureContextMenus(host)`, `showBlockContextMenu`, `showBulletContextMenu`, `showSidebarContextMenu`, `hideAllContextMenus`, `closeTextAndBulletContextMenus`; incluye las acciones `ctx-*` (formato, estructura, tarea, flashcard, oclusión, copiar/pegar). |
| `ui/native-scrollbar.ts`, `native-scrollbar.test.ts` | Barra de scroll nativa teñida con el acento actual: `syncNativeScrollbarTheme()` agrupa la invocación en un frame y llama `set_native_scrollbar_style` solo en Tauri (el CSS sigue funcionando si GTK rechaza el color). |

### Stores

| Archivo | Responsabilidad |
| :--- | :--- |
| `appearance-preference.ts`, `appearance-preference.test.ts` | Tema y acento compartidos: claves, `ACCENT_COLORS`, `AccentColor`, `isAccentColor`, lectura/escritura. |
| `flashcard-page-filter.ts`, `flashcard-page-filter.test.ts` | Filtro de notas de Flashcards persistido (`sinnotas-flashcard-pages`). |
| `flashcard-progress.ts`, `flashcard-progress.test.ts` | Normalización del progreso diario de repaso (`FlashcardProgressStats`). |
| `page-title.ts`, `page-title.test.ts` | `validatePageTitle(value, pageId, pages)`: vacío, caracteres inválidos y duplicados. |
| `pomodoro-settings.ts`, `pomodoro-settings.test.ts` | Preferencias del Pomodoro compartidas: claves, límites, `readPomodoroSettings`, `writePomodoroSetting`. |

### Vistas y servicios

| Archivo | Responsabilidad |
| :--- | :--- |
| `services/page-export.ts`, `page-export.test.ts` | `exportFileName()`, `selectionExportFileName()`, `sortPagesForExport()`, `swapPage()`, `movePageBelow()`, `DEFAULT_EXPORT_BATCH_SIZE` y `exportPageAsPlainText(page, host)` / `exportPagesAsPlainText(pages, host, {batchSize})` (diálogo nativo o descarga web; varias notas se combinan en un único .txt con precarga por lotes y progreso, en el orden recibido: alfabético por defecto o manual). |
| `views/flashcard-explorer-actions.ts`, `flashcard-explorer-actions.test.ts` | Suspender/reactivar y eliminar tarjetas por lotes con rollback. |
| `views/flashcard-explorer-state.ts`, `flashcard-explorer-state.test.ts` | Orden, selección múltiple, anchos y persistencia del Listado. |
| `views/flashcard-explorer-table.ts` | Fila, selección y menú contextual del Listado. |
| `views/flashcard-filter-editor.ts` | Editor del árbol de filtros (grupos AND/OR y hojas por campo). |
| `views/journal-calendar.ts`, `journal-calendar.test.ts` | Modelo compartido del calendario de diarios (42 días desde lunes). |
| `views/note-find-bar.ts`, `views/note-find-bar.test.ts` | Buscador y reemplazo dentro de la nota (`NoteFindController`); scroll del rango de la coincidencia (`scrollRangeIntoView`). |
| `views/occlusion-preview.ts` | `createImageOcclusionPreview()` y `configureOcclusionPreview({ resolveDisplayImageUrl })`: vista previa de una tarjeta de oclusión con zoom, máscaras y resolución de imagen inyectada. |
| `views/backlinks-panel.ts` | `renderBacklinks()`/`scheduleRenderBacklinks()` y `configureBacklinksPanel(host: BacklinksPanelHost)`: listas entrantes y salientes, contadores, carga paginada y snippets, con token de descarte. |
| `views/occlusion-zoom.ts`, `occlusion-zoom.test.ts` | Topes/paso del zoom de oclusión y `clampOcclusionZoom`. |
| `views/omnibar-sections.ts` | Secciones e iconos del desplegable del omnibar. |
| `views/snapshot-state.ts`, `snapshot-state.test.ts` | Texto del estado de snapshots y validación del formulario. |
| `views/task-due.ts`, `task-due.test.ts` | Vencimiento de tareas: parseo, urgencia y tinte. |
| `views/time-format.ts`, `time-format.test.ts` | `formatDuration`, `formatSnapshotRemaining` y `timestampImageFileName`. |
| `reference-pane-layout.test.ts` | Contratos del panel de referencias (ancho, grafo, apilado y edición). |

### Mobile

| Archivo | Responsabilidad |
| :--- | :--- |
| `mobile/appearance.ts`, `appearance.test.ts` | Tema, acento y tamaño de texto de Mobile: `MobileAppearance` aplica y persiste las preferencias (`MobileTheme`, `AppearanceElements`, `AppearanceHost`); `applyOnAccentColor()` fija `--mobile-on-accent` con el mejor contraste para el degradado de acento; `systemTheme()` resuelve claro/oscuro y `drawerTone()` deriva los tonos del cajón lateral. |
| `mobile/contrast.ts`, `contrast.test.ts`, `mobile-contrast.test.ts` | Contraste WCAG compartido: `relativeLuminance(hex)`, `contrastRatio(background, foreground)` y `bestTextOn(backgrounds, candidates)`, que elige el texto legible sobre un degradado y que usa el logo Mobile. |
| `mobile/language-options.ts`, `language-options.test.ts` | Estado del selector de idioma Mobile: `markActiveLanguageOption(root, preference)` marca la opción activa, `showsTranslationWarning(language?)` decide si toca avisar de traducciones sin revisar (ko/zh/hi) y `syncLanguageNotice(root)` ajusta el aviso. Los nombres de idioma llevan `data-i18n-skip` y no se traducen. |
| `mobile/fsrs-sheet.ts`, `fsrs-sheet.test.ts` | Hoja FSRS de Mobile: `FsrsSheet` pinta el selector de mazo (`renderDeckSelect`) y los campos de parámetros/recálculo sobre `FsrsSheetElements`; `FsrsSheetHost` guarda. El guardado sigue en la app. |
| `mobile/learning-mode.ts`, `learning-mode.test.ts` | Modo aprendizaje: `applyLearningMode(active, host)` alterna la vista y `LearningModeHost` aporta el repintado; la preferencia vive en `sinnotas-learning-mode`. |
| `mobile/maintenance-recalc.ts`, `maintenance-recalc.test.ts` | Recálculo masivo de propiedades FSRS desde Ajustes Mobile: `applyFlashcardMaintenance(host)` confirma con `MaintenanceConfirmOptions` y delega el lote en `runFlashcardMaintenance`; `MaintenanceRecalcHost` aporta páginas, mazos y guardado. |
| `mobile/notes-list.ts`, `notes-list.test.ts` | Lista de notas de un mazo: `renderNotesList(host)` pinta el árbol filtrado por lotes; `NotesListPagination` y `NotesListHost` aportan búsqueda, plegado, página y token de render. |
| `mobile/occlusion-controller.ts` | Apertura, guardado y cierre del editor de oclusiones de Mobile: `OcclusionEditorController` con `OcclusionContext` (tarjeta/página/bloque) y `OcclusionHost` (historial, guardado, refresco de tarjeta). |
| `mobile/page-actions.ts`, `page-actions.test.ts` | Acciones de página de Mobile: renombrar la nota abierta (`renameCurrentPage`, `RenamePageHost`) y crear una nueva (`createNewPageNote`, `CreatePageHost`). |
| `mobile/page-editor-sheet.ts`, `page-editor-sheet.test.ts` | Apertura y cierre de la hoja del editor de página: `openPageEditor`/`closePageEditor` sobre `PageEditorRefs` y `PageEditorHost` (renombrar en blur/Enter, pintar bloques, volcar escrituras pendientes). |
| `mobile/pomodoro-panel.ts`, `pomodoro-panel.test.ts` | Panel del Pomodoro: `renderPomodoroPanel(panel, host)` pinta reloj, controles, duraciones y preferencias; `PomodoroPanelHost` conecta con el estado y los ajustes. |
| `mobile/settings-editor.ts` | Markup de la hoja de Ajustes de Mobile: `settingsEditorTemplate()` cuyos ids y `data-*` son el contrato que `review-app.ts` consulta en `refs`. |
| `mobile/sidebar-chrome.ts`, `sidebar-chrome.test.ts` | Estado visual de la navegación lateral: `syncSidebarActive`, `isSidebarOverlay()` (overlay en pantallas estrechas) y `setSidebarLabel()` (etiqueta accesible y tooltip de la marca). |
| `mobile/sidebar-sheets.ts`, `sidebar-sheets.test.ts` | Montaje de hojas como sección de la sidebar: `SidebarSheets` mueve el editor al cuerpo, lo devuelve a su scrim y aparca las hojas montadas antes de vaciar; `SidebarSheetsRefs`/`SidebarSheetsHost`. |
| `mobile/ribbons.ts`, `ribbons.test.ts` | `MobileRibbons`: construcción y teñido de la cinta del ribbon. |
| `mobile/task-menu.ts`, `task-menu.test.ts` | `TaskMenuController`: menú de una tarea (estado, editar texto, borrar). |
| `mobile/tasks-view.ts`, `tasks-view.test.ts` | Etiqueta/ciclo de estado, tarjeta de tarea y tamaño de página; `cycleTaskStatus(host)` cicla el chip de la sección (`renderTaskChip`, `TaskChipHost`). |

### Resto de la consolidación

| Archivo | Responsabilidad |
| :--- | :--- |
| `editor/tree-engine.test.ts` | Tests del árbol: expansión de ancestros (`expandAncestorsToBlock`) y operaciones de bloques. |
| `i18n-languages.test.ts` | Cobertura de los diccionarios ko/hi y de la lista compartida de idiomas. |
| `mobile/clean-tasks.ts`, `clean-tasks.test.ts` | Limpieza de tareas completadas antiguas en Mobile (`cleanCompletedTasks(days, host)`). |
| `mobile/decks-view.ts`, `decks-view.test.ts` | Editor de mazos de Mobile: `DeckEditor` (apertura, validación, guardado con rollback, borrado en dos pasos y cierre), además de la etiqueta de stats, la tarjeta de mazo, la fila del árbol de notas y la lista de mazos. |
| `mobile/new-task-form.ts` | Formulario de nueva tarea con fecha y guardado en el diario. |

### API nueva de la consolidación

| Archivo | Símbolos exportados |
| :--- | :--- |
| `src/editor/fsrs-settings.ts` | `parseFSRSWeights` |
| `src/editor/markdown-table.ts` | `TableFormatAction`, `formatTableCellValue` |
| `src/i18n.ts` | `INTERFACE_LANGUAGE_OPTIONS`, `LANGUAGE_AUTO_LABEL` |
| `src/mobile/appearance.ts` | `AppearanceElements`, `AppearanceHost`, `MobileAppearance`, `MobileTheme`, `drawerTone`, `systemTheme` |
| `src/mobile/clean-tasks.ts` | `CleanTasksHost` |
| `src/mobile/decks-view.ts` | `DeckCardOptions`, `DeckEditor`, `DeckEditorHost`, `DeckEditorRefs`, `DeckNameInput`, `DeckNameResult`, `DeckRowHost`, `DecksListOptions`, `allDeckStats`, `appendDeckRow`, `createDeckCard`, `deckStatsLabel`, `renderDecksList`, `validateDeckEditorName` |
| `src/mobile/fsrs-sheet.ts` | `FsrsSheet`, `FsrsSheetElements`, `FsrsSheetHost` |
| `src/mobile/learning-mode.ts` | `LearningModeHost`, `applyLearningMode` |
| `src/mobile/maintenance-recalc.ts` | `MaintenanceConfirmOptions`, `MaintenanceRecalcHost`, `applyFlashcardMaintenance` |
| `src/mobile/maintenance.ts` | `MobileMaintenanceHost`, `clearReviewLog`, `repairProgressCorruption` |
| `src/mobile/new-task-form.ts` | `NewTaskFormHost`, `openNewTaskForm` |
| `src/mobile/notes-list.ts` | `NotesListHost`, `NotesListPagination`, `renderNotesList` |
| `src/mobile/occlusion-controller.ts` | `OcclusionContext`, `OcclusionEditorController`, `OcclusionHost` |
| `src/mobile/page-actions.ts` | `CreatePageHost`, `RenamePageHost` |
| `src/mobile/page-blocks.ts`, `page-blocks.test.ts` | `PageBlocksHost`, `addBlockAfterBlock`, `configurePageBlocks`, `renderNoteBlock`, `renderNoteBlockTree` |
| `src/mobile/contrast.ts` | `bestTextOn`, `contrastRatio`, `relativeLuminance` |
| `src/mobile/language-options.ts` | `markActiveLanguageOption`, `showsTranslationWarning`, `syncLanguageNotice` |
| `src/mobile/page-editor-sheet.ts` | `PageEditorHost`, `PageEditorRefs` |
| `src/mobile/pomodoro-panel.ts` | `PomodoroPanelHost`, `renderPomodoroPanel` |
| `src/mobile/ribbons.ts` | `RibbonProgress` |
| `src/mobile/settings-editor.ts` | `settingsEditorTemplate` |
| `src/mobile/sidebar-chrome.ts` | `isSidebarOverlay`, `setSidebarLabel` |
| `src/mobile/sidebar-sheets.ts` | `SidebarSheets`, `SidebarSheetsHost`, `SidebarSheetsRefs` |
| `src/mobile/task-menu.ts` | `TaskMenuHost` |
| `src/mobile/tasks-view.ts` | `TaskCardOptions`, `TaskChipHost`, `createTaskCard`, `cycleTaskStatus`, `nextTaskStatus`, `renderTaskChip`, `taskStatusLabel` |
| `src/services/page-export.ts` | `PageExportHost`, `PagesExportHost` |
| `src/settings/about-panel.ts` | `AboutPanelHost`, `configureAboutPanel`, `showAboutPanel` |
| `src/settings/appearance-panel.ts`, `appearance-panel.test.ts` | `AppearancePanelHost`, `configureAppearancePanel`, `ensureSystemFontsLoaded`, `getFontSize`, `initAppearanceSettings`, `refreshFontSizeControls`, `setFontSize`, `syncAccentLabel` |
| `src/settings/focus-panel.ts` | `FOCUS_SETTINGS_SECTION_KEY`, `FocusPanelHost`, `FocusSettingsSection`, `configureFocusPanel`, `getStatsYear`, `loadStatsYear`, `readFocusSettingsSection`, `renderFocusStatistics`, `setFocusStatsEntries`, `setFocusTotalMinutes`, `switchFocusSettingsSection` |
| `src/settings/flashcard-cleanup-panel.ts` | `FlashcardCleanupPanelHost`, `configureFlashcardCleanupPanel` |
| `src/settings/flashcard-decks-panel.ts` | `FlashcardDecksPanelHost`, `activeFlashcardDeck`, `configureFlashcardDecksPanel`, `fillFlashcardPagesCreatedTimes`, `flashcardPageCreatedMs`, `flashcardScanPages`, `getActiveFlashcardDeckId`, `getFlashcardDeckFile`, `getFlashcardPageFilter`, `pageDeckFSRSSettings`, `persistFlashcardDeckFile`, `refreshFlashcardDecksFromVault`, `renameFlashcardPageReferences`, `renderFlashcardPagesFilter`, `setFlashcardDeckFile`, `updateFlashcardPagesProgress` |
| `src/settings/gamepad-panel.ts` | `GamepadPanelHost`, `configureGamepadPanel` |
| `src/settings/fsrs-panel.ts` | `FsrsPanelHost`, `configureFsrsPanel`, `renderFSRSDeckSelect`, `renderFSRSSettings`, `renderFlashcardRecalcControls` |
| `src/settings/maintenance-panel.ts` | `MaintenancePanelHost`, `configureMaintenancePanel` |
| `src/settings/page-scope-panel.ts` | `PageScopePanelHost`, `configurePageScopePanel`, `pageInGlobalScope`, `renderPageScopeList` |
| `src/settings/settings-dom.ts` | `setSettingsRoot`, `settingsElement` |
| `src/settings/pomodoro-panel.ts` | `PomodoroPanelHost`, `PomodoroSettingsView`, `configurePomodoroPanel` |
| `src/settings/rating-keys-panel.ts` | `configureRatingKeysPanel`, `getRatingKeys`, `initRatingKeys` |
| `src/settings/review-activity-panel.ts`, `review-activity-panel.test.ts` | `ReviewActivityPanelHost`, `configureReviewActivityPanel`, `renderFlashcardHeatmap` (el test de años usa una ventana móvil de 365 días y tolera que el 31-dic el rango natural toque un solo año) |
| `src/settings/review-data-panel.ts` | `ReviewDataPanelHost`, `configureReviewDataPanel` |
| `src/settings/saved-panel.ts` | `SavedPanelHost`, `configureSavedPanel`, `refreshSavedPanel` |
| `src/settings/updates-panel.ts` | `UpdatesPanelHost`, `UpdatesService`, `configureUpdatesPanel`, `initUpdateSettings` |
| `src/store/appearance-preference.ts` | `ACCENT_STORAGE_KEY`, `DEFAULT_ACCENT`, `PreferenceStorage`, `THEME_STORAGE_KEY`, `ThemePreference`, `readAccentPreference`, `readThemePreference`, `writeAccentPreference`, `writeThemePreference` |
| `src/store/flashcard-page-filter.ts` | `FLASHCARD_PAGES_STORAGE_KEY`, `PageFilterStorage`, `readFlashcardPageFilter`, `writeFlashcardPageFilter` |
| `src/store/flashcard-progress.ts` | `defaultFlashcardProgressStats`, `normalizeFlashcardProgressStats` |
| `src/store/page-title.ts` | `PageTitleCandidate` |
| `src/store/pomodoro-settings.ts` | `POMODORO_SETTING_KEYS`, `POMODORO_SETTING_LIMITS`, `PomodoroSettingField`, `PomodoroSettingsStorage`, `normalizePomodoroSetting` |
| `src/ui/context-submenu.ts` | `closeAllContextSubmenus`, `closeContextSubmenu`, `initializeContextSubmenus`, `openContextSubmenu` |
| `src/ui/context-menus.ts` | `ContextMenusHost`, `closeTextAndBulletContextMenus`, `configureContextMenus`, `hideAllContextMenus`, `showBlockContextMenu`, `showBulletContextMenu`, `showSidebarContextMenu` |
| `src/ui/native-scrollbar.ts` | `syncNativeScrollbarTheme` |
| `src/views/flashcard-explorer-actions.ts` | `ExplorerActionsHost`, `setCardsSuspended` |
| `src/views/flashcard-explorer-format.ts` | `flashcardTypeLabel` |
| `src/views/flashcard-explorer-state.ts` | `FLASHCARD_EXPLORER_DIRECTION_STORAGE_KEY`, `FLASHCARD_EXPLORER_SORT_STORAGE_KEY`, `FlashcardExplorerStorage`, `persistFlashcardExplorerSort`, `readFlashcardExplorerSort` |
| `src/views/flashcard-explorer-table.ts` | `EXPLORER_MENU_ICONS`, `ExplorerTableHost`, `createFlashcardExplorerRow`, `hideExplorerContextMenu`, `installExplorerMenuDismissal`, `openExplorerMenuAt` |
| `src/views/flashcard-filter-editor.ts` | `FlashcardFilterEditor`, `FlashcardFilterEditorOptions` |
| `src/views/block-render.ts` | `BlockRenderHost`, `configureBlockRender`, `renderBlockNode`, `renderMarkdownText` |
| `src/views/editor-shortcuts.ts` | `EditorShortcutsHost`, `configureEditorShortcuts`, `handleEditorKeyDown`, `renderEditor` |
| `src/views/journal-calendar.ts` | `JOURNAL_WEEKDAY_KEYS`, `JournalCalendarDay`, `buildJournalCalendarDays`, `journalMonthLabel` |
| `src/views/flashcard-scope-picker.ts` | `FLASHCARD_PAGES_PER_PAGE`, `FlashcardScopePicker`, `FlashcardScopePickerHost`, `FlashcardScopePickerOptions`, `configureFlashcardScopePicker`, `createFlashcardScopePicker` |
| `src/views/bullet-selection.ts` | `BulletSelectionHost`, `clearBulletSelection`, `configureBulletSelection`, `copySelectedBullets`, `cutSelectedBullets`, `deleteSelectedBullets`, `getBulletSelection`, `getBulletSelectionAnchorId`, `indentSelectedBullets`, `outdentSelectedBullets`, `refreshBulletSelection`, `selectAllBullets`, `selectBulletRange`, `setBulletSelection`, `setBulletSelectionAnchorId`, `toggleBulletSelection` |
| `src/views/box-selection.ts` | `BoxSelectionHost`, `configureBoxSelection`, `resetPointerSelection` |
| `src/views/note-find-bar.ts` | `NoteFindHost`, `initNoteFindBar`, `scrollRangeIntoView` |
| `src/views/omnibar-sections.ts` | `OMNIBAR_ICONS`, `OmnibarSectionKind`, `ensureOmnibarSection`, `omnibarIcon` |
| `src/views/omnibar.ts` | `OmnibarController`, `OmnibarHost`, `initOmnibar` |
| `src/views/reference-pane.ts` | `ReferencePaneController`, `ReferencePaneHost`, `ReferencePaneOptions` |
| `src/views/snapshot-state.ts` | `SnapshotFormParse`, `SnapshotFormValues`, `describeSnapshotState`, `parseSnapshotFormValues` |
| `src/views/slash-menu.ts` | `SLASH_COMMANDS`, `SlashMenuHost`, `SlashMenuState`, `configureSlashMenu`, `getSlashMenuState`, `handleSlashMenuKeyDown`, `hideSlashMenu`, `hideSlashMenuFor`, `isSlashMenuOpen`, `updateSlashMenu` |
| `src/views/table-cells.ts` | `TableCellsHost`, `activeTableCell`, `applyTableEditToBlockTable`, `configureTableCells`, `focusTableCell`, `formatSelectedTableCell`, `installTableInteraction`, `saveTableChanges`, `selectTableCell`, `selectedTableCellInfo`, `updateSelectedTableCell` |
| `src/views/table-toolbar.ts` | `TableToolbarHost`, `createTableToolbar` |
| `src/views/task-due.ts` | `TaskDueTint`, `formatTaskDueDate`, `localDayStart`, `parseTaskDueDateValue`, `taskDueTint`, `taskDueUrgency` |

Métodos de superficie citados: `buildRibbons()` (review-app, monta `MobileRibbons`) y `renderGroup()` (render recursivo privado de `FlashcardFilterEditor`).
