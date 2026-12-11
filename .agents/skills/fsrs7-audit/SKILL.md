---
name: fsrs7-audit
description: Revisar que el repaso FSRS-7 de SinNotas funcione correctamente —34 pesos, cotas de retención y pasos, intervalos fraccionarios, vencimientos, lectura/escritura de propiedades y deshacer—; usar al tocar fsrs.ts, fsrs-settings.ts, flashcards-manager.ts o al auditar programación de repasos.
---

# Auditoría FSRS-7 — SinNotas

Propósito: verificar que el algoritmo y su persistencia sigan siendo correctos. **Revisa y reporta**; no cambies el motor salvo petición explícita y test que demuestre el fallo.

## 1. Mapa

| Archivo:símbolo | Responsabilidad |
| --- | --- |
| `src/editor/fsrs.ts` — `FSRSEngine`, `nextInterval`, `computeDueDate`, `formatInterval`, `previewRatings` | Motor FSRS-7 y vectores dorados |
| `src/editor/fsrs-settings.ts` — `normalizeFSRSParameters`, `parseLearningSteps` | 34 pesos, retención, pasos y validación |
| `src/views/flashcards-manager.ts` — `parseBlockFSRS`, `readScheduleSnapshot`, `updateBlockFSRS`, `applyScheduleSnapshot`, `rate`, `readProperty`, `stripScheduledProperties` | Lectura/escritura de programación en Markdown |
| `src/store/review-progress.ts` — `record`, `takeUndo`, `commitUndo`, `takeRedo`, `commitRedo`, `getStatsCounters`, `readYearStats`, `clearScope`, `purgeCards` | Stats anónimas + ring de 10; en Tauri persiste vía `tauri/commands.ts` (`readReviewStatsCmd`/`writeReviewStatsCmd`, `readReviewRingCmd`/`writeReviewRingCmd`, `clearReviewScopeCmd`, `clearReviewStatsScopeCmd`, `purgeReviewRingCardsCmd`) sobre `.sinnotas/progress/reviews/<YYYY>/<MM>.txt` + `review-ring.txt`; sin JSON legacy, sin `SINNOTAS-REVIEW-LOG`, sin migración |
| `src/desktop.ts` — `applyFSRSRating`, `findReviewCardBlock`; `src/mobile/review-app.ts` — `rate` | Flujo de calificación en escritorio y APK |
| `src/editor/flashcard-target.ts` — `resolveCardTargetIds`; `src/desktop.ts` — `cardTargetIds`, `createBasicCardFromSelection`, `deleteFlashcardsInSelection` | Atajos `Alt+R`/`Alt+T`: resuelven el bullet objetivo (selección → foco real → cursor guardado) y evitan duplicar `#card` en bullets que ya generan tarjeta |

## 2. Invariantes que deben cumplirse

1. **34 pesos**: los 34 pesos por defecto son `FSRS7_DEFAULT_WEIGHTS` (de `ts-fsrs/models/fsrs-7`, reexportados por `fsrs.ts`; `FSRS7_WEIGHT_COUNT = 34`); **quien acota** los valores fuera de rango es `clipFSRS7Parameters()`, que se aplica en `FSRSEngine` y en `normalizeFSRSParameters`; `normalizeFSRSParameters` devuelve arrays nuevos.
2. **Cotas**: `requestRetention ∈ [0.7, 0.97]`, pasos de aprendizaje/reaprendizaje estrictamente crecientes y `< 1` día. `maximumInterval`: en `fsrs-settings.ts` se acota `1 ≤ maximumInterval ≤ 36500`; en `FSRSEngine` solo `>= 1` sin techo.
3. **Números**: todo intervalo calculado es finito, positivo y no retrógrado; un `raw < 1` se conserva (minutos/horas/segundos); `raw >= 1` se redondea. `formatInterval` distingue s/m/h/d/mo/y y no muestra `24h` cuando corresponde `1d`. En estado **Review** el intervalo mínimo es 1 día (`graduatingInterval`) y las calificaciones nunca se invierten (`Again ≤ Hard ≤ Good ≤ Easy`); lo blinda el fuzz sembrado de `fsrs.test.ts`.
4. **Fechas**: `computeDueDate` conserva la hora en fraccionales y normaliza a inicio de día local en `>= 1` día (decisión documentada).
5. **Rastro rápido**: `card-s-fast` ausente se normaliza a `0.8 · stability`; `ease-factor` se conserva pero no muta.
6. **Propiedades**: solo líneas `clave:: valor` al inicio de línea son metadatos. Un `hint` de `image-occlusions::` con `card-s:: 99` **no** debe crear programación ni romperse al escribir. CRLF no debe mezclarse con LF al guardar.
7. **Una programación por bloque**: las tarjetas de oclusión del mismo bloque comparten estado; al calificar se sincronizan todas en memoria y se registra un solo evento.
8. **Rollback**: si falla `savePage` o `record`, se revierten contenido **en disco**, estadísticas y celebración; si falla `persist` en undo/redo, se restauran el evento y las pilas.
9. **Teclas de calificación**: cuatro teclas no vacías, únicas y comparables (`normalizeRatingKeys`).
10. **Identidad**: `card.id = fc-<tipo>-<page.id>-<b-N>`; la huella ignora propiedades FSRS y espacios. No cambiarla sin migrar el diario. La identidad es **derivada + huella**, no se añade `card-id::` en esta iteración (no se reescriben notas); el ring guarda `pageId`, `blockId`, `cardFingerprint`, `before`/`after`, y `locateReviewBlock()` relocaliza por huella cuando cambia el `b-N` o el título. Si el usuario exige id persistente, abrir fase aparte. El diario de repaso persiste en **`.sinnotas/progress/reviews/<YYYY>/<MM>.txt`** (stats mensuales anónimas) + **`.sinnotas/progress/review-ring.txt`** (ring de 10). No hay JSON de repasos, no hay bloque `SINNOTAS-REVIEW-LOG`, no hay migración. Markdown sigue siendo fuente de verdad de tarjetas/FSRS. El índice derivado de flashcards usa IDs distintos (`ci-<page_path>::<block_id>`); no mezclar con `card.id` al resolver colas.
11. **Fechas numéricas (Fase 7)**: `Flashcard.dueMs` y `lastReviewedMs` deben sincronizarse en `scanPages()`, `rate()` y `updateCardInSession()`; `isDue`, `orderReviewCards` y el orden del explorador las consultan primero. Todo el manager usa `parseIsoMs()` (componentes + `Date.UTC`), **nunca `Date.parse` en la ruta de escaneo**; hay un test con 10.000 tarjetas y `vi.spyOn(Date,"parse")` que exige 0 llamadas. Si se cambia el formato de `due-date`/`last-reviewed`, actualizar `parseIsoMs()`, `syncNumericDates()` y el índice (`CardIndexEntry.due`) a la vez.
12. **Atajos de creación/borrado**: sin selección de bullets, el objetivo es el `.block-editor` enfocado (incluso si `cursorState` apunta a otro bullet por un clic previo); solo se usa el cursor guardado cuando no hay foco en un editor. Con selección gana la raíz de mayor jerarquía. No añadir `#card` si `isFlashcardBlockContent()` ya es `true` (`::`, cloze, oclusión): cambiaría la pregunta y la huella. Quitar marcadores conserva el contenido y la indentación. Los avisos están traducidos a en/zh.

13. **Sanguijuelas y límites diarios**: una nota con `leech: true` en su frontmatter queda fuera de la cola normal (`card.leeched`) hasta que se quite la propiedad; el umbral es por mazo o global (`sinnotas-flashcard-leech-threshold`). Los límites diarios (nuevas/repasos) viven en `limits` del mazo o en `sinnotas-flashcard-daily-limits`, y el uso del día se deriva de `last-reviewed` (sin contadores externos).

## 3. Verificación automática

```bash
npx tsc --noEmit
npm test -- src/editor/fsrs.test.ts src/editor/fsrs-settings.test.ts \
  src/views/flashcards-manager.test.ts src/store/review-progress.test.ts \
  src/editor/rating-keys.test.ts src/editor/flashcard-target.test.ts \
  src/editor/flashcard-markers.test.ts src/views/flashcard-image-layout.test.ts
npm test
git diff --check
```

Si se tocó Rust: `cargo test --manifest-path src-tauri/Cargo.toml --lib`.

**Fuzz recomendado** (cuando se cambie el motor): estados 0–3, `S ∈ [1e-4, 36500]`, `D ∈ {1,5,10}`, `elapsed ∈ [0, 36500]`, ratings 1–4 → esperar **0** NaN/Infinity/0 y **0** vencimientos retrógrados. La auditoría F15 lo ejecutó sin fallos.

## 4. Comprobaciones manuales (app real)

1. Calificar con `1-4`, con teclas reconfiguradas, con gamepad y en modo focus; verificar que no se salta tarjeta al revelar.
2. Bloque con dos oclusiones: calificar una, cerrar y reabrir; comprobar estado compartido y deshacer.
3. Forzar fallo de escritura (mes actual o `review-ring.txt` de solo lectura), calificar y abrir el `.md`: no debe quedar programación nueva; contadores intactos; memoria no adelantada.
4. Deshacer/rehacer varias veces forzando fallo de `write_review_progress`.
5. Calificar y cambiar de bóveda inmediatamente: el evento debe quedar en la bóveda original.
6. Dos notas con el mismo título: comprobar en cuál se escribe el repaso (desktop usa `page.id`; móvil debe hacer lo mismo).
7. Editar a mano un `hint` con `card-s:: 99` y calificar: el JSON de oclusiones debe seguir siendo válido.
8. Esperar a que venza un paso corto (1–10 min) **con la sesión aún activa**: `scheduleFlashcardDueRecheck()` / `scheduleDueRecheck` `setTimeout`, `appendDueCards` al final sin reordenar; no antes `savePage` + `reviewProgress.record`; no si sync/persist/history. `appendDueCards` no duplica pendiente; no `reviewCards.length` total.
9. `Sincronizar`: `resetReviewQueue` + `applyPageFilter`, `startFlashcardsSession` await, `applySnapshot`, `clearDueRecheck`, no append durante sync, **no reinicia FSRS disco**; pending counts no inflados; `Today` separado.

## 5. NO tocar sin decisión o migración

- Pesos, `computeDueDate`, `formatInterval` y vectores dorados: están validados.
- Tolerancia de `scheduleNumbersEqual`/`scheduleDatesEqual` e inferencia de estado legacy: evitan falsos conflictos entre dispositivos.
- `cardFingerprint` (incluido `.toLowerCase()`): cambiarlo invalida el diario histórico.
- IDs de oclusión por índice de región: estabilizarlos exige migración del formato.
- Herencia dinámica de parámetros globales en mazos sin `fsrs`: es decisión de producto.

## Referencias

`docs/SinNotas.md` (fases y decisiones), skill `calidad-pruebas`.
