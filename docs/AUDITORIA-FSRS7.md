# Auditoría FSRS-7 · paridad de capas

Re-auditoría: 2026-12-17 · Solo lectura (no se modificó código para este informe).
Original: 2026-12-12. Esta revisión revalida cada hallazgo contra el código actual y
retira los ya resueltos.

Evidencia por **ruta + símbolo** (convención de `estructure`; los números de línea no
se documentan). Estados: **Conforme**, **Parcial**, **Divergencia intencional**,
**Ausente**, **N/A**. Severidad solo en lo que sigue abierto.

## Inventario (capa → módulos de SinNotas)

| Capa | Módulos |
| :--- | :--- |
| C1 motor ↔ política | `src/editor/fsrs.ts` (`FSRSEngine`), `src/editor/scheduler.ts` (`decideSchedule`, `decideAllSchedules`, `interpretPreview`, `classifyQueue`), `src/views/flashcards-manager.ts` (`rate`, `getRatingPreviews`) |
| C2 estados y pasos | `fsrs.ts` (`learningTransition`, `learningStepInterval`, `previewRatings`), `scheduler.ts` (`classifyQueue`) |
| C3 graduación | `fsrs.ts` (`previewRatings`), `scheduler.ts` |
| C4 lapsos/relearning | `fsrs.ts` (`previewRatings`, `learningTransition`) |
| C5 sanguijuelas | `src/editor/leech.ts`, `desktop.ts` (`applyFSRSRating`), `mobile/review-app.ts` (`rate`), `flashcards-manager.ts` (`scanPages`) |
| C6 post-proceso | `fsrs.ts` (`nextInterval`, `computeDueDate`, `previewRatings`) |
| C7 cola y límites | `flashcards-manager.ts` (`applyPageFilter`, `applyDailyLimits`, `orderReviewCards`, `burySiblings`), `src/store/flashcard-limits.ts` |
| C8 retención | `src/editor/fsrs-settings.ts`, `fsrs.ts` (`nextInterval`), mazos (`flashcard-decks.ts` → `deckFSRSSettings`) |
| C9 optimizador | N/A: los 34 pesos se editan a mano y se validan (`fsrs-settings.ts` → `normalizeFSRSParameters`) |
| C10 recálculo | `desktop.ts` (acciones de «Recalcular propiedades»), `flashcard-maintenance.ts` |
| C11 datos/undo/sync | `src/editor/review-ring.ts` + `src/store/review-progress.ts`, stats mensuales `.txt`, sync por archivos de la bóveda |
| C12 filtros/extensiones | N/A; equivalente: mazo activo + modo Aprendizaje (`flashcards-manager.ts` → `setIncludeAllCards`) |
| C13 índice derivado | `src-tauri/src/repetition_index.rs` (`CardIndexEntry`, `CardIndexFile`, `entries_from_blocks`) + `src/store/flashcard-index-store.ts` |
| C14 simulador | `src/editor/load-simulator.ts` + panel de Ajustes › Repaso |

## Matriz de paridad

| Ítem | Estado | Evidencia |
| :--- | :--- | :--- |
| Motor puro separado de la política | **Conforme** | `fsrs.ts` es el motor puro; `scheduler.ts` centraliza la decisión (`decideSchedule`, `decideAllSchedules`, `interpretPreview`, `classifyQueue`) y `flashcards-manager.ts` la consume en `rate`/`getRatingPreviews`. La cola y sus límites siguen en el manager, que es sesión, no política FSRS. |
| S90 mostrada vs traza interna | **Divergencia intencional** | `desktop.ts` muestra `S`, `D` y `Reps` crudos en el badge; no se deriva S90. |
| Dos trazas persistidas | **Conforme** | `fsrs.ts` → `memoryState` normaliza `stabilityFast` a `0,8·S` si falta; el snapshot guarda `card-s-fast` y el índice (schema v4) incluye `CardIndexEntry.stability_fast`. |
| Tiempo fraccional hasta la respuesta | **Conforme** | `flashcards-manager.ts` → `elapsedDays` usa `lastReviewDate` frente a `Date.now()` al calificar. |
| Migración por replay | **Divergencia intencional** | No hay revlog por tarjeta (las stats son anónimas); se migran formatos legacy de propiedades. |
| Tabla C2 de estados | **Conforme** | `fsrs.ts` → `learningTransition`: Again→paso 1; Hard→media de 1 y 2 en el primer paso, repite después; Good→siguiente o gradúa; Easy→gradúa. Tests por celda en `scheduler.test.ts`. |
| Paso que cruza el día → interday y cuenta al límite | **Conforme** | `fsrs.ts` → `learningStepInterval` convierte a 1 día si el paso cruza la medianoche; `scheduler.ts` → `classifyQueue` lo marca `interday` y cuenta contra el límite de repasos. |
| Cola intradía con prioridad | **Conforme** | `flashcards-manager.ts` → `orderReviewCards` recoge primero pasos intradía, después interday y al final repasos/nuevas; cada grupo ordenado por vencimiento. |
| Learn-ahead | **Divergencia intencional** | `flashcardLearnAheadMs = 0` fijo; no hay control. |
| Pasos vacíos (short-term FSRS) | **Parcial** | `fsrs-settings.ts` → `parseLearningSteps("")` devuelve `[]` y la tarjeta gradúa al instante; no hay aviso de ≥1 día ni tabla de intervalos en la UI. |
| Intervalo mínimo de 1 día al graduar | **Conforme** | `fsrs.ts` → `previewRatings` (suelo cuando `nextCardState === 2`). |
| Easy desde cualquier paso | **Conforme** | `learningTransition` (rating 4 gradúa). |
| Lapso solo desde Review | **Conforme** | `fsrs.ts` → `previewRatings`; cubierto en `scheduler.test.ts`. |
| Mínimo tras relearning | **Conforme** | Suelo de 1 día en Review tras el reaprendizaje. |
| Sanguijuela: umbral y marca | **Conforme** | `leech.ts`: umbral por mazo o global, acción configurable (`notify`/`suspend`), suspensión por nota (`suspended: true`) y por tarjeta (`card-suspended:: true`), reactivación desde el explorador. Sin avisos periódicos a mitad de umbral. |
| Redondeo y máximo | **Conforme** | `fsrs.ts` → `nextInterval` (fraccional <1, redondeo ≥1, tope `maximumInterval`). |
| Orden monotónico de botones | **Conforme** | Guarda en `previewRatings`; test de fuzz sembrado en `fsrs.test.ts`. |
| Fuzz de intervalos | **Ausente** | No implementado (decisión). El fuzz sembrado de los tests verifica monotonía, no introduce aleatoriedad en producción. |
| Load balancer / Easy Days | **Ausente** | No implementados. |
| Límites diarios (nuevas/repasos) | **Conforme** | `flashcard-limits.ts` + `flashcards-manager.ts` → `applyDailyLimits`; el uso se deriva de `last-reviewed`. |
| Límites después de ordenar | **Conforme** | `applyPageFilter` ordena con `orderReviewCards` y después aplica `applyDailyLimits`. |
| Burying de hermanas | **Conforme** | `flashcards-manager.ts` → `burySiblings` entierra el resto de regiones de oclusión del mismo bloque; las básicas y cloze no se entierran entre sí. |
| DR por mazo y global | **Conforme** | `fsrs-settings.ts` (cotas 0,7-0,97), `flashcard-decks.ts` → `deckFSRSSettings`. |
| Simulador de carga | **Conforme** | `load-simulator.ts` (curva FSRS) y panel en Ajustes › Repaso. |
| Optimizador de pesos | **N/A** | No se entrenan pesos. |
| Recálculo/reprogramación | **Conforme** | `flashcard-maintenance.test.ts`: lotes de 40, guardado por página, salto de páginas ya correctas, cancelación sin guardar lote incompleto, y acciones `reset`, `reset FSRS`, `convert`, `reschedule` y `due-dates` con los ajustes del mazo de cada nota. |
| Ring de undo/redo | **Conforme** (propio) | `review-ring.ts` (10 eventos, snapshots before/after, merge por id/updatedAt) + `review-progress.ts`. |
| Undo restaura cola | **Divergencia intencional** | No se rebobina la cola más de un paso; se restauran las propiedades. |
| Revlog tipo/intervalo | **N/A** | No hay tabla de eventos por tarjeta; stats anónimas por mes/hora/dispositivo. |
| Mazos filtrados | **N/A** | Equivalentes: mazo activo y modo Aprendizaje. |
| Extensiones / add-ons | **N/A** | No hay sistema de extensiones. |

## Invariantes

| Invariante | Estado |
| :--- | :--- |
| I1 lapso solo al fallar desde Review | **Conforme** |
| I2 cada respuesta actualiza el estado | **Conforme** (motor en cada calificación) |
| I3 Again < Hard ≤ Good < Easy | **Conforme** (guarda monotónica; fuzz sembrado) |
| I4 botón mostrado = intervalo aplicado | **Conforme** (`getRatingPreviews` y `rate` comparten `decideSchedule`/`decideAllSchedules`) |
| I5 paso que cruza el día pasa a interday y cuenta | **Conforme** (`learningStepInterval` + `classifyQueue` + límite de repasos) |
| I6 mover de mazo recalcula | **Conforme** (`applyActiveFlashcardDeckFilter` fija parámetros y rehace la cola) |
| I7 suspendidas/enterradas no se reprograman | **Conforme** (suspensión por nota/tarjeta y entierro de hermanas existen y se excluyen de la cola) |
| I8 undo restaura estado, cola, contadores | **Parcial** (estado y ring sí; la cola no rebobina más de un paso) |
| I9 reprogramar dos veces es idempotente | **Parcial** (`reschedule` probado; la doble ejecución no está asertada explícitamente) |
| I10 el diario refleja tipo e intervalo | **N/A** (no hay diario por tarjeta; el ring guarda snapshots) |

## Cobertura de pruebas (escenarios)

| Área | Dónde |
| :--- | :--- |
| Motor, bordes, monotonicidad y fuzz sembrado | `fsrs.test.ts`, `fsrs-settings.test.ts` |
| Tabla C2, lapso, interday y clasificación de cola | `scheduler.test.ts` |
| Graduación y transición de estados | `flashcard-graduation.test.ts` |
| Propiedades, persistencia, conversión idempotente | `flashcards-manager.test.ts` |
| Ring y stats mensuales | `review-progress.test.ts`, `review-stats.test.ts`, `review-ring.test.ts` |
| Índice derivado: schema v4, trazas, flags, `card_count` de cloze/oclusión, consultas acotadas | `repetition_index.rs` (tests + `perf_tests` condicionados por `SINNOTAS_PERF_INDEX`) |
| Mantenimiento y reprogramación | `flashcard-maintenance.test.ts` |
| Límites diarios y orden de cola | tests de `flashcard-limits.ts` + `flashcards-manager.test.ts` |
| Simulador de carga | `load-simulator.test.ts` |
| Sanguijuelas y suspensión | `leech.test.ts`, `flashcards-manager.test.ts` |
| Mobile (repaso, editor de nota, FSRS) | `review-app`, `page-blocks`, `page-editor-sheet`, `fsrs-sheet` y `settings-layout` en `src/mobile/*.test.ts` |

Sin cobertura automatizable en esta máquina: mando, portapapeles del sistema, APK en dispositivo y menú contextual nativo del WebView (matriz manual de las skills `calidad-pruebas`/`mobile`).

## Hallazgos abiertos

Todos son menores o decisiones de producto; no queda ningún bug crítico o alto.

1. **Media · pasos vacíos**: sin aviso ni tabla de intervalos cuando la lista de pasos queda vacía.
2. **Baja · fuzz / load balancing / Easy Days**: ausentes por decisión; si se adoptan, hacerlo con tests y presupuesto.
3. **Baja · learn-ahead**: fijo en 0; exponerlo es decisión de producto.
4. **Baja · badge S90**: el badge muestra la estabilidad cruda.
5. **Baja · undo de cola**: el ring restaura propiedades, no rebobina la cola más de un paso.
6. **Baja · avisos de sanguijuela**: no hay recordatorios a mitad de umbral.
7. **Baja · I9**: falta un test explícito de doble reprogramación idempotente.

## Decisiones

Resueltas desde la auditoría original:

- Índice: representación **compacta** en el directorio de datos de la app (no en la bóveda sincronizada), schema v4 con ambas trazas, estado, flags y `card_count`. Sin SQLite.
- Dos trazas: se conservan `card-s` y `card-s-fast` con nombres canónicos.
- Sanguijuela: acción configurable (avisar o suspender), por mazo o global.
- Burying de hermanas y simulador de carga: adoptados.
- Límites diarios: se aplican después de ordenar.

Pendientes de decisión:

- ¿Se adopta fuzz de intervalos, load balancing o Easy Days, o se declaran descartados?
- ¿Se expone learn-ahead configurable?
- ¿El badge muestra S90 en vez de la estabilidad cruda?

## Mediciones

Tests condicionados por `SINNOTAS_PERF_INDEX=1` (y `SINNOTAS_PERF_INDEX_COUNT`):
`repetition_index.rs` → `perf_tests::perf_index_query_budget` y `perf_compact_query_budget`.

| Métrica (presupuesto) | Índice anterior · 1 M (debug, histórico) | Compacto actual · 3 M (release) |
| :--- | ---: | ---: |
| Consulta con backlog (< 50 ms) | 303 ms | **37 ms** |
| Consulta completa | 2 053 ms | **138 ms** |
| Binario | 194 MB | **231 MB** (tope 256) |
| RAM (< 300 MB) | 297 MB | **228 MB** |
| Decodificación | 4,9 s | **184 ms** |

`MAX_ENTRIES` es ahora de 5 M (antes 1 M), así que una bóveda de 3 M carga. La columna histórica sigue siendo útil como referencia del coste de la representación anterior, pero no del estado actual.

`CardIdWindow.total` sigue sin consumirse en la UI; aun así, el índice ya expone `card_count` por bloque (grupos de oclusión y eliminaciones cloze), así que el contrato coincide con lo que cuenta el manager.
