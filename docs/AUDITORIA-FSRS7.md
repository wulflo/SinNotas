# Auditoría FSRS-7 · paridad de capas y plan

Fecha: 2026-12-12 · Solo lectura (no se modificó código para este informe).

Evidencia por **ruta + símbolo** (convención de `estructure`; los números de línea no
se documentan). Estados: **Conforme**, **Parcial**, **Divergencia intencional**,
**Bug**, **Ausente**, **N/A**. Severidad: crítica / alta / media / baja.

## Inventario (capa → módulos de SinNotas)

| Capa | Módulos |
| :--- | :--- |
| C1 motor ↔ política | `src/editor/fsrs.ts` (`FSRSEngine`), `src/editor/scheduler.ts` (`decideSchedule`, `decideAllSchedules`, `interpretPreview`), `src/views/flashcards-manager.ts` (`rate`, `getRatingPreviews`) |
| C2 estados y pasos | `fsrs.ts` (`learningTransition`, `previewRatings`), `scheduler.ts` (`classifyQueue`) |
| C3 graduación | `fsrs.ts` (`previewRatings`), `scheduler.ts` |
| C4 lapsos/relearning | `fsrs.ts` (`previewRatings`, `learningTransition`) |
| C5 sanguijuelas | `src/editor/leech.ts`, `desktop.ts` (`applyFSRSRating`), `mobile/review-app.ts` (`rate`), `flashcards-manager.ts` (`scanPages`) |
| C6 post-proceso | `fsrs.ts` (`nextInterval`, `computeDueDate`, `previewRatings`) |
| C7 cola y límites | `flashcards-manager.ts` (`applyPageFilter`, `applyDailyLimits`, `orderReviewCards`), `src/store/flashcard-limits.ts` |
| C8 retención | `src/editor/fsrs-settings.ts`, `fsrs.ts` (`nextInterval`), mazos (`flashcard-decks.ts` → `deckFSRSSettings`) |
| C9 optimizador | N/A: los 34 pesos se editan a mano y se validan (`fsrs-settings.ts` → `normalizeFSRSParameters`) |
| C10 recálculo | `desktop.ts` (acciones de «Recalcular propiedades»), `flashcard-maintenance.ts` |
| C11 datos/undo/sync | `src/editor/review-ring.ts` + `src/store/review-progress.ts`, stats mensuales `.txt`, sync por archivos de la bóveda |
| C12 filtros/extensiones | N/A; equivalente: mazo activo + modo Aprendizaje (`flashcards-manager.ts` → `setIncludeAllCards`) |

## Matriz de paridad

| Ítem | Estado | Evidencia | Severidad |
| :--- | :--- | :--- | :--- |
| Motor puro separado de la política | **Parcial** | `fsrs.ts` → `FSRSEngine` envuelve el modelo FSRS-7 abierto; la política estaba mezclada y ahora empieza a separarse en `scheduler.ts`. `flashcards-manager.ts` aún contiene pasos y orden. | alta |
| S90 mostrada vs traza interna | **Divergencia intencional** | `desktop.ts` muestra `card.fsrs.stability` cruda en el badge; no se deriva S90. | baja |
| Dos trazas persistidas | **Parcial** | `fsrs.ts` → `memoryState` normaliza `stabilityFast` a `0,8·S` si falta; el formato de snapshot soporta `card-s-fast` (`fsrs-snapshot-format.ts`), el índice v2 no la guarda (`repetition_index.rs` → `CardIndexEntry`). | alta |
| Tiempo fraccional hasta la respuesta | **Conforme** | `flashcards-manager.ts` → `elapsedDays` usa `lastReviewDate` frente a `Date.now()` al calificar. | - |
| Migración por replay | **Ausente** | No hay revlog; se migran formatos legacy de propiedades. | media |
| Tabla C2 de estados | **Conforme** (base) | `fsrs.ts` → `learningTransition`: Again→paso 1; Hard→media de 1 y 2 en el primer paso, repite después; Good→siguiente o gradúa; Easy→gradúa. Tests por celda en `scheduler.test.ts`. | - |
| Paso que cruza el día → interday y cuenta al límite | **Parcial** | `scheduler.ts` → `classifyQueue` lo marca interday, pero `computeDueDate` conserva la hora exacta (<1 día) sin convertir a días y el límite diario cuenta por estado de la tarjeta. | alta |
| Cola intradía con prioridad | **Parcial** | `orderReviewCards` ordena new-first/reviews-first/mixed, sin prioridad intradía específica. | media |
| Learn-ahead | **Divergencia intencional** | `flashcardLearnAheadMs = 0` fijo; no hay control. | baja |
| Pasos vacíos (short-term FSRS) | **Parcial** | `learningTransition` gradúa al instante y FSRS programa; no hay aviso de ≥1 día ni tabla de intervalos. | media |
| Intervalo mínimo de 1 día al graduar | **Conforme** | `fsrs.ts` → `previewRatings` (suelo cuando `nextCardState === 2`). | - |
| Easy desde cualquier paso | **Conforme** | `learningTransition` (rating 4 gradúa). | - |
| Lapso solo desde Review | **Conforme** | `fsrs.ts` → `previewRatings`; cubierto en `scheduler.test.ts`. | - |
| Mínimo tras relearning | **Conforme** | Suelo de 1 día en Review tras el reaprendizaje. | - |
| Sanguijuela: umbral y marca | **Parcial** | `leech.ts` marca la página (`leech: true`) y `flashcards-manager.ts` la señala; sin suspensión, sin avisos cada medio umbral, sin acción configurable más allá del umbral. | media |
| Redondeo y máximo | **Conforme** | `fsrs.ts` → `nextInterval` (fraccional <1, redondeo ≥1, tope `maximumInterval`). | - |
| Orden monotónico de botones | **Conforme** | Guarda en `previewRatings`; test de fuzz sembrado en `fsrs.test.ts`. | - |
| Fuzz | **Ausente** | No implementado (decisión). | baja |
| Load balancer / Easy Days | **Ausente** | No implementados (no hay equivalente móvil). | baja |
| Límites diarios (nuevas/repasos) | **Conforme** (nuevo) | `flashcard-limits.ts` + `flashcards-manager.ts` → `applyDailyLimits`; el uso se deriva de `last-reviewed`. | - |
| Límites después de ordenar | **Divergencia intencional** | `applyPageFilter` limita antes de `orderReviewCards` (por simplicidad); sólo afecta el orden cuando hay selección parcial. | media |
| Burying de hermanas | **Ausente** | No implementado. | media |
| DR por mazo y global | **Conforme** | `fsrs-settings.ts` (cotas 0,7-0,97), `flashcard-decks.ts` → `deckFSRSSettings`. | - |
| Simulador de carga | **Ausente** | No existe. | media |
| Optimizador de pesos | **N/A** | No se entrenan pesos. | - |
| Recálculo/reprogramación | **Parcial** | `desktop.ts` ofrece vencimientos, reprogramar FSRS, convertir 4.5→7 y reset; idempotencia y fail-soft por lote **no verificado**. | media |
| Ring de undo/redo | **Conforme** (propio) | `review-ring.ts` (10 eventos, snapshots before/after, merge por id/updatedAt) + `review-progress.ts`. | - |
| Undo restaura cola | **Divergencia intencional** | No se rebobina la cola más de un paso; se restauran las propiedades. | baja |
| Revlog tipo/interválo | **N/A** | No hay tabla de eventos por tarjeta; stats anónimas por mes/hora/dispositivo. | - |
| Mazos filtrados | **N/A** | Equivalentes: mazo activo y modo Aprendizaje. | - |
| Extensiones / add-ons | **N/A** | No hay sistema de extensiones. | - |

## Invariantes

| Invariante | Estado |
| :--- | :--- |
| I1 lapso solo al fallar desde Review | **Conforme** |
| I2 cada respuesta actualiza el estado | **Conforme** (motor en cada calificación) |
| I3 Again < Hard ≤ Good < Easy | **Conforme** (guarda monotónica; fuzz sembrado) |
| I4 botón mostrado = intervalo aplicado | **Conforme** (Fase B: misma decisión en `getRatingPreviews` y `rate`) |
| I5 paso que cruza el día pasa a interday y cuenta | **Parcial** (se marca interday; no se convierte a días ni descuenta del límite) |
| I6 mover de mazo recalcula | **Conforme** (`applyActiveFlashcardDeckFilter` fija parámetros y rehace la cola) |
| I7 suspendidas/enterradas no se reprograman | **N/A** (no existen suspensión ni burying; las sanguijuelas sí siguen en la cola) |
| I8 undo restaura estado, cola, contadores | **Parcial** (estado y ring sí; la cola no rebobina más de un paso) |
| I9 reprogramar dos veces es idempotente | **No verificado** |
| I10 el diario refleja tipo e intervalo | **N/A** (no hay diario por tarjeta; el ring guarda snapshots) |

## Escenarios mínimos

Cubiertos por tests: 1-4 (tabla C2 en `scheduler.test.ts`), 5 parcial (sanguijuela), 6-7 parcial, 9 parcial, 10 (fuzz/bordes del motor), 16 parcial (undo).
Sin cobertura: 8 exacto (día empieza a las 5 h), 11 (max interval con fuzz), 12-15 (DR/parámetros, presets, mazos filtrados, tarjeta huérfana).

## Top de hallazgos

1. **Crítica · escala**: el índice no soporta 3 M (tope de 1 M entradas, 256 MB; consulta con backlog 303 ms con 1 M). Ver medición F0.
2. **Alta · traza rápida**: no se persiste de forma fiable; el índice no la guarda → R imprecisa.
3. **Alta · paso interday**: no se convierte a días ni cuenta contra el límite de repasos.
4. **Alta · granularidad** de oclusiones: el índice cuenta bloques y el manager grupos.
5. **Media · sanguijuelas** sin suspensión, avisos periódicos ni acción configurable.
6. **Media · burying** de hermanas ausente.
7. **Media · simulador de carga** ausente.
8. **Media · recálculo**: idempotencia y fail-soft por lote sin verificar.
9. **Media · límites** aplicados antes de ordenar.
10. **Baja · fuzz / balanceo / días fáciles** ausentes (decisión consciente).

## Decisiones que necesito

- Índice v3: ¿guardar S90 derivada o las dos trazas con un nombre canónico?
- ¿Se adopta fuzz y load balancing o se declaran descartados?
- ¿La sanguijuela suspende, etiqueta o solo avisa?
- ¿SQLite embebido (nueva dependencia) o estructura compacta sin dependencias?
- ¿El índice derivado se mueve fuera de la carpeta sincronizada de la bóveda?

## Mediciones F0 / F2a (2026-12-12)

Tests condicionados por `SINNOTAS_PERF_INDEX=1` (y `SINNOTAS_PERF_INDEX_COUNT`):
`repetition_index.rs` → `perf_tests::perf_index_query_budget` y `perf_compact_query_budget`.

| Métrica (presupuesto) | Actual · 1 M (tope) | Actual · 3 M | Compacto en producción · 3 M (release) |
| :--- | :--- | :--- | :--- |
| Consulta con backlog (< 50 ms) | 303 ms | no carga (tope 1 M) | **37 ms** |
| Consulta completa | 2 053 ms | - | **138 ms** |
| Binario | 194 MB | ~582 MB | **231 MB** (tope 256) |
| RAM (< 300 MB) | 297 MB | ~890 MB | **228 MB** |
| Decodificación | 4,9 s | - | **184 ms** |

Los tiempos del índice anterior están en build de test (debug); la columna compacta se midió en release, que es como corre la app. Se cumple el presupuesto de consulta gracias a la representación compacta + selección parcial O(N) en vez de ordenar todo.

Decisión derivada: la estructura compacta (`Vec` ordenado por `(due, block)` + búsqueda binaria) cumple los presupuestos sin dependencias nuevas; SQLite solo aportaría transaccionalidad/consultas ad-hoc. `CardIdWindow.total` no se consume en el frontend, así que el desajuste bloque↔grupo de oclusiones no es visible hoy (se corrige al migrar).
