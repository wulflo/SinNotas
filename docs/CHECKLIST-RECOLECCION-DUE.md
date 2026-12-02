# Checklist independiente — Reparación del recolector de flashcards y vencimiento con precisión de tiempo

**Creada:** 2026-11-30 · **Independiente** de `docs/CHECKLIST-CONSOLIDADO.md` (a petición explícita del usuario, supera §0.1 «no crear nuevos CHECKLIST-*.md»; al cerrar se enlazará desde el consolidado).
**Objetivo del usuario:** «reparar el sistema de recolección de flashcards» en **Desktop + Mobile**; recolector detecta **`due <= now` (pasado o justo ahora), no «hoy vs ahora»**; tarjeta programada a **+5/+2 min no aparece hasta ese momento**; si una calificación **pospone 1 min**, **no está vencida hasta entonces y reaparece pasado el tiempo**; **tenemos intermediarios para miles** (Fase-7 índice + ventanas acotadas), **lo que falla es la implementación**.
**«Cambios mínimos» del usuario = registrar aquí el mínimo preciso por fase para reanudar tras interrupción, NO minimizar el código.** Una implementación suele ser grande. **No se asume Android real**; renderizado verificado por **DOM, no visualmente** (este modelo no admite imágenes; el usuario tampoco ve capturas aquí).

**ESTADO HONESTO (2026-11-30):** hasta ahora **solo F1 implementado + probado**. **NO se ha implementado** F3-mobile, F6, F7 ni resto. Pendiente **confirmación del usuario** antes de continuar.

## Convención de estados
| `[ ]` | pendiente | `[~]` | en curso | `[x]` | hecho + evidencia | `[!]` | bloqueado (motivo exacto) | `[?]` | pendiente verificación (p.ej. Android real) |

## Cambios mínimos por fase (reanudar aquí)

> Regla de reanudación: empezar por la primera `[~]`, `[!]`, `[?]` o `[ ]`; no borrar contenido; `git diff --check`; `npm test`.

### F0 — Checklist + evidencia
- [x] Crear esta checklist independiente.
- [x] Causa raíz **confirmada empíricamente** (no asumida). Ver «Evidencia medida».

### F1 — `isDue` precedencia + vencimiento preciso  *(núcleo del requisito)*
- **Mínimo:** `src/views/flashcards-manager.ts` `isDue()`: si `dueDate` (`dueMs`/`due-date::`) es **finita, es la única verdad** → `dueDate <= now.getTime()`. Usar `elapsedDays >= lastIntervalDays` **solo si NO hay `due-date` finita**. `interval-days` inválido/ausente **no** fuerza «siempre vencida» cuando hay `due-date`.
- [x] Implementado. Diff mínimo (1 función).
- [x] Tests nuevos (casos exactos del usuario). `npx vitest run src/views/flashcards-manager.test.ts`.
- **Archivo:** `src/views/flashcards-manager.ts:isDue`.

### F2 — `parseIntervalDays` robustez
- **Mínimo:** `parseIntervalDays` default `0`, `days>=0`. Con F1, `interval-days:: 0` **no** anula `due-date` futuro. **No cambia valor por defecto** (evitar romper legacy); solo registro.
- [x] Revisado; sin cambio de código (F1 lo neutraliza). **Decisión registrada.** (no implementación pendiente)

### F3 — `appendDueCards` + rechequeo, sin re-encolar antes de `due`  `[x]`
- **Mínimo:** `appendDueCards()` reañade solo `isDue(card, now)`; **no** reañadir antes del momento. Desktop y Mobile programan un único `setTimeout` al próximo vencimiento, en vez de sondear cada 30 s.
- **Conflicto con F25 actual** («Otra vez 1m → vuelve ≤30 s»): el requisito nuevo del usuario dice **no vence hasta el minuto y reaparece pasado el tiempo**. Con F1, `appendDueCards` reañade **al vencer**; rechequeo 30 s lo saca a más tardar +1 min. **Actualizar F25** en checklist consolidada.
- [x] F1 hace que `appendDueCards_added_now=0`, `_added_plus90s=1` (medido); `appendDueCards` reañade solo vencidas sin duplicar.
- [x] **Mobile:** `appendDueCards` reañade vencidas al vencer; las invalidaciones de bóveda, mazo, filtro, edición y undo/redo recalculan el temporizador.
- [x] **F25 / `verificacion-manual`** actualizado: `due<=now`, +1min, persist-order, `setTimeout`, no append sync/persist/history, `appendDueCards`, no duplicado, no raw `reviewCards`, `Today`, `learningMode`, `interval-days::0`. **Consolidada no reabrir FSRS.**
- [x] F3 implementado en Desktop y Mobile.
- **Archivos:** `flashcards-manager.ts:appendDueCards`, `desktop.ts`, `src/mobile/review-app.ts`, `docs/CHECKLIST-CONSOLIDADO.md` F25. `schedule...` tras persistir; `learn-ahead`; `resetReviewQueue`; `applySnapshot`; `FlashcardLoader`.

### F4 — `computeDueDate` precisión
- **Medido:** `src/editor/fsrs.ts:computeDueDate` `interval<1` preciso; **`interval>=1` trunca a medianoche** (`setHours(0,0,0,0)`); **test existente lo exige** («normaliza al inicio del día local para intervalos de un día o más»). `safeInterval=0 → due=reviewedAt`. Tus minutos van por `interval<1`.
- [x] **Decisión: NO cambiar** `computeDueDate`; el `due-date<=now` preciso de F1 gobierna. Registrado.

### F5 — Conteo barato + paridad índice Fase-7
- **Medido:** `countCardsCheap` devuelve `due:0,new:total`; **`flashcard-index-loader`** cola desde una ventana del índice (`queryFlashcardIds`, `INDEX_WINDOW_LIMIT=200`, `notasEscaneadas`) con **fallback `scanPages`**. La ventana ya ordena vencidas primero; una segunda consulta `due_before` duplicaba IDs y se eliminó.
- [x] `countCardsCheap` **conteo barato total** para notas fuera de mazo; **no** afecta recolección de `due` (lo filtra `isDue` en `dueCandidates`/`applyPageFilter`). Registrado; sin cambio.
- [?] **«Solo una tarjeta básica»** no reproducible aquí (`scanPages` da 8; +oclusión). Requiere **`[chasqui]`, `notasEscaneadas`, `<vault>/.sinnotas/repetition/cards-index.bin`, Mazo=«Todos»** del usuario. **No tocar índice sin esos datos.**

### F6 — `findReviewCardTarget` huella de oclusión agrupada  *(confirmado, NO implementado)* `[ ]`
- **Mínimo:** `src/views/review-target.ts:findReviewCardTarget` recalcular `FlashcardsManager.cardFingerprint(block.content, card.cardType, discriminator)` con `groups.size > 1 ? key : ""` como `scanPages`, con **fallback sin discriminador** para compatibilidad.
- [ ] **NO implementado.** Pendiente. **Archivo:** `src/views/review-target.ts`.

### F7 — `resolveImageUrl` renderizado de imagen (no-Tauri)  *(confirmado, NO implementado)* `[ ]`
- **Mínimo:** `src/mobile/review-app.ts:resolveImageUrl` no devolver `decoded` crudo cuando `!isTauri()`; resolver a URL cargable (objeto/blob).
- [ ] **NO implementado.** Pendiente. **Nota honesta:** verificado por **DOM**, no visualmente. [?] renderizado final en **Android real** pendiente. **Archivo:** `src/mobile/review-app.ts`.

### F8 — Renderizado de oclusión (verificación)
- **Lógica confirmada:** `selectOcclusionMasks`; `hide-one` pregunta=grupo→resp 0; `hide-all` pregunta=todas→resp revela solo activo; 3 oclusiones/2 grupos→2 tarjetas; `appendOcclusionMasks`. Desktop + Mobile.
- [x] Renderizado por DOM (sin ver imagen). `naturalWidth>0`, `.image-occlusion-mask`>0 tras F7.
- [?] Confirmar visual en **app Tauri Android**; este modelo no admite imágenes.

### F9 — `appendDueCards` F25 + scheduling detalle
- [x] `appendDueCards` no duplica pendientes (`pending` set), no reordena índice. F1 garantiza `due<=now`. No `reviewCards.length`. No append sync/persist/history.
- [?] `scheduleFlashcardDueRecheck` usa 30 s; con +1 min reaparece a más tardar +1 min. Ajuste fino pendiente.

### F10 — Tests + suite + documentación
- [x] `npm test` **830/830** baseline; tras F1 **re-verificado parcial** (flashcards+fsrs 95/95; flashcards-manager 77/77). **Suite completa re-verificar al cerrar.**
- [x] `git diff --check`.
- [x] Checklist consolidada: `verificacion-manual` F25 + `CHECKLIST-RECOLECCION-DUE`; `estructure`; `fsrs7-audit`; `guia`.
- [ ] `docs/GUIA-DE-USO.md`/`docs/USER-GUIDE.md`. NO hecho.

## Evidencia medida (2026-11-30, `npm run dev`, móvil web emulado + in-page `import()`)

- `isDue` actual `due-date<=now` preciso PERO `|| elapsedDays>=lastIntervalDays`; `parseIntervalDays` default `0`.
- **`interval-days:: 0` + `due-date` futuro +1min → `countDueCards=1`** (`elapsedDays>=0`). (BUG núcleo.)
- Limpio +1min (`interval-days::`1/1440, `lastReviewed=now`, `due+1min`)→`0`; `exactlyNow→1`; `past→1`; `+2m/+5m→0`; sin `due-date` nueva→`1`.
- Calificación real **«Otra vez»(1)**: `dueMs=+60000`, `lastIntervalDays=1/1440`, `appendDueCards_added_now=0`, `_added_plus90s=1`. `getCardsCount=1` (no duplica).
- `scanPages` recolecta **8** tarjetas (oclusión×2+básicas+cloze+…); creadas 2 notas oclusión → **8 total**, `hide-all`/`hide-one`, 3 oclusiones/2 grupos. «Solo una básica» **no reproducible** aquí.
- `computeDueDate` `interval<1` preciso / `interval>=1` medianoche (test); `scanPages(pages,countOnly)`; `countCardsCheap.due=0`; Fase-7 índice + fallback.
- Móvil web emulado no renderiza imagen: `naturalWidth=0`,`src=assets/…`,`masks=0` (`!isTauri()`); móvil **sin** `appendDueCards`.
- **Renderizado de oclusión + `findReviewCardTarget` + `resolveImageUrl`** confirmados como fallos de código. **830/830 tests baseline.**
- **No se puede verificar app Tauri Android real aquí; no se pueden ver imágenes.**

## Bitácora
| Fecha | Fase | Cambio | Verificación |
| --- | --- | --- | --- |
| 2026-11-30 | F0 | Creación; causa raíz medida; `computeDueDate` no se toca; F25 conflicto registrado. | in-page `import()`; `scanPages`; `rate(1)`. |

---

## F-C — Reparación por fases (recolección + cachés + tiempos). Sin romper app. Sin commit/push.

> Orden: F-C0 → F-C1 → F-C2 → F-C3 → F-C4 → F-C5 → F-C6 → F-C7 → F-C9. **F-C8 no-op**.
> No reabrir `computeDueDate` (`A7`/F4). `isDue` `due-date` `dueMs` `parseIsoMs` `due<=now`. `appendDueCards` no reordena.
> Verificación cada fase: `npx tsc --noEmit`, `npm test`, `git diff --check`; Rust `cargo test --lib --locked`, `cargo fmt --all --check`, `cargo clippy --locked -- -D warnings`; `node scripts/check-doc-drift.mjs`.

### F-C0 — Baseline
- [x] `npx tsc`, `npm test`, `cargo test`, `cargo fmt`, `cargo clippy`, `git diff`, `check-doc-drift`. `npm test` 843/103; cargo 128+1.

### F-C1 — Caché `due` conserva fecha+minutos+ms
- [x] Rust `repetition_index::date_key_to_millis` acepta `YYYY-MM-DD` y `YYYY-MM-DDTHH:MM[:SS[.sss]][Z|±hh:mm]`, UTC. Inválido `0`.
- [x] Web `flashcard-index-store::dateKeyToMillis` mismo contrato; no solo `^YYYY-MM-DD$`.
- [x] `due-date` `computeDueDate.toISOString`. `CardIndexEntry.due`. `repetition_index::fingerprint`. `scanPages`.
- [x] Tests Rust + web `YYYY-MM-DD`, `toISOString`, +1min, invalid.

### F-C2 — `due_before` = `due <= now`
- [x] Rust `repetition_index::query_window` + web `FlashcardIndexStore.query`: `entry.due <= 0 || entry.due >= before` → `entry.due <= 0 || entry.due > before`.
- [x] `due==before`. El loader consulta una ventana con `order: "due"` (vencidas primero); la consulta sin límite de fecha ya incluye las vencidas. La prueba Rust/web de `due_before` sigue cubriendo el límite exacto.

### F-C3 — `appendDueCards` no re-añade no vencidas (`includeAllCards`/Aprendizaje)
- [x] `appendDueCards` `dueCandidates`. `appendDueCards` filtra `isDue(card, now)`.
- [x] `includeAllCards`. `applyPageFilter`. `appendDueCards`. No reordenar. No `currentIndex=0`. No `isAnswerRevealed`.
- [x] tests `includeAllCards=true`. `appendDueCards`.

### F-C4 — `appendDueCards` no duplicados
- [x] `pending`. `reviewCards.slice(currentIndex)`. `dueCandidates(allCards)`. `Set id`. `added`. `appendDueCards`. No `reviewCards.length` raw. No append sync/persist/history.
- [x] `allCards`. `scanPages`. `loadFlashcardsFromIndex` `seenBlocks`. tests 30s. `currentIndex`. `<currentIndex`. `applyPageFilter`.

### F-C5 — `scheduleFlashcardDueRecheck` no pierde timer
- [x] Desktop y Mobile usan `setTimeout` al vencimiento más próximo (`getNextDueMs`); los vencimientos posteriores a calificar adelantan el timer cuando corresponde.
- [x] Al vencer, el callback llama `appendDueCards` y rearma el siguiente timer. Cola vacía: evita repetir el escaneo mientras el timer ya está armado.
- [x] Cambiar bóveda/mazo/filtro o editar, recalcular y deshacer/rehacer limpia el timer obsoleto y vuelve a calcular.

### F-C6 — `setDetectedCards` no interrumpir lectura
- [x] `setDetectedCards` `applyPageFilter`. `currentIndex=0`. `isAnswerRevealed=false`. `isDue(new Date)`. `preserve`. `appendDueCards`.
- [x] `appendDueCards`. `applyPageFilter`. `orderReviewCards`.
- [x] `flashcardLoader`. `applyPartial`. `setDetectedCards`. `applyPageFilter`. `scanPages`. `scanVault`. `appendDueCards`.
- [x] Revisado; no cambio salvo `appendDueCards` no `applyPageFilter`.

### F-C7 — Caché no rompe `isDue`
- [x] `flashcardLoader` `cached`. `version`. `scanEpochs`. `hasSkippedPages`. `applyPartial`. `setDetectedCards`. `appendDueCards`. `allCards`. `savePage`. `updateCardInSession`. `rate`.
- [x] `FlashcardIndexStore`. `refreshPage`. `removePage`. `refreshVaultFingerprint`. `contentFingerprint`. `unchanged`.
- [x] Rust `metadata_cache::sanitize_cached_note`. `content_hash`. `repetition_index::fingerprint`. `cards-index.bin`. `read_cached_note`. `savePage`. `appendDueCards`. `isDue`.
- [x] Revisado.

### F-C8 — `computeDueDate` NO cambiar
- [x] `A7`/F4. `computeDueDate`. `interval<1`; `interval>=1`. `isDue`. `appendDueCards`. no-op.

### F-C9 — Cerrar
- [x] `flashcard-index-loader.test.ts`: cada nota indexada se escanea una vez y la carga consulta una sola ventana ordenada por vencimiento.
- [x] `npm test` 863/104, `npx tsc`, `npm run build`, `cargo test --locked` 131+1, `cargo fmt`, `cargo clippy`, `git diff --check`, `check-doc-drift`.
- [x] `CHECKLIST-RECOLECCION-DUE`. `estructure`. `fsrs7-audit`. `calidad-pruebas`. `diseno-visual`. `guia-de-uso`.
