ANILLO DE 10 + ESTRUCTURA MENSUAL DE STATS (fuente mensual única + pasado inmutable + mantenimiento)
Versión nueva SIN liberar (sin migración de datos de usuarios)
Nota: NO es una fase F13 del checklist base (que termina en F12); es tarea extra.
REGLA DE ORO: tras CADA paso, ejecutar verificación. Si falla, detener.

REGLA: `[x]` = completado y verificado en código; `[ ]` = pendiente. No marcar `[x]` lo no implementado.

==================== ESTADO ACTUAL (honesto) ====================
- `[x]` FASE 0, FASE 1, FASE 2 (infra aditiva F2.2-F2.6; F2.1 NO porque plano sigue conservado hasta full-switch), FASE 3.
- `[x]` en código hoy: anillo=10; Rust monthly aditivo; frontend puro monthly; comandos; F4.1 espejo-focus + F4.2 espejo-review ADITIVO verificado.
- `[x]` FASE 4 full-switch (fuente monthly única, no plano, no espejo `mirrorMonthly`, pasado inmutable, solo mes actual, transaccional, `undone-target`, `clearScope` mensual, `read_review_stats`=merge monthly, `write` solo mes actual, `web` monthly fuente) — APLICADO y verificado; detalle y resultados al final de FASE 4.
- `[ ]` FASE 5 mantenimiento Ajustes Desktop+Mobile regenerar — NO aplicado.
- `[ ]` FASE 6 verificación de esta checklist — NO cerrada (app verde general, pero F4 no aplicado).
- `[ ]` FASE 7 docs de esta checklist monthly-única — pendiente (docs actualmente describen aditivo+plano).

==================== ARQUITECTURA CORREGIDA ====================

FUENTE DE VERDAD:
- Persistente = ESTADÍSTICAS MENSUALES:
  `.sinnotas/progress/reviews/<YYYY>/<MM>.txt` y `.sinnotas/progress/focus/<YYYY>/<MM>.txt`
- Formato interno idéntico al plano (`SINNOTAS-REVIEW-STATS:v1` / `SINNOTAS-FOCUS-STATS:v1` + líneas `date|...`).
- NO se usa/escribe `review-stats.txt` plano NI `focus-stats.txt` plano (fuente monthly única).
- Ring `.sinnotas/progress/review-ring.txt` = **10 entradas**, separado, para undo/redo.

PASADO INMUTABLE / PRESENTE MUTABLE:
- **Meses pasados** (`<YYYY>/<MM>.txt` anteriores al mes actual + meses antiguos del año presente): logs append-only, **NO se sobrescriben** en operación normal; NO se recomputan; **solo se borran por mantenimiento** (`clearScope` / Ajustes / repair).
- **Se sobrescribe SOLO el mes actual** (`<YYYY-current>/<MM-current>.txt`, presente; "año/mes presente"): merge + escritura atómica por archivo. No se reescribe ningún mes pasado.

RING = 10 + APP LEE RING + COPIA:
- `REVIEW_RING_LIMIT = 10`. evento guarda `at`, `date`, `hour`, `deviceId`, `pageId`, `blockId`, `cardId`, `rating`, `fingerprint`, `before`/`after`, `state`, `updatedAt`.
- Undo/redo (`rebuildStacks`, `commitUndo`, `commitRedo`) **a partir del ring**; **app lee del ring y edita copiando valores del ring**. Solo se puede deshacer/rehacer sobre los últimos 10 eventos.
- `applied` + `undone` contadores PN separados. `applied` past intacto; `undone` según DECISIÓN `undone-target` (abajo).

TRANSACCIONAL (ya no "espejo aditivo best-effort"):
- `mirrorMonthly` / `saveStatsMonthly` espejo aditivo se **ELIMINA**; NO escribir plano + mensual.
- `repo.saveStats` → escribir **solo mes actual** monthly atómico; rollback **solo memoria + mes actual**, NO meses pasados; `loadStats` recarga monthly.
- `saveStats`/`saveRing` + rollback intactos a nivel app; no se rompe si el mensual falla → **reportar error**, NO `catch{}` silencioso; "regenerar" cubre recuperación.
- append*Monthly solo si se usa append sobre **mes actual**; con `write` merge por mes actual no hace falta.

MANTENIMIENTO (Ajustes > Mantenimiento; Desktop + Mobile):
- **Regenerar si la sintaxis se rompe.** Parse → si `ok:false`, re-escribir archivo limpio.
  - Regenerar `review-ring.txt` (sintaxis inválida): re-serializar `this.ring` (≤10). App lee ring + copia.
  - Regenerar monthly `<YYYY>/<MM>.txt`: reescribir header + líneas válidas; **mes actual** recomputa `applied`/`undone` + 24 bins del mes; regenerar lo reciente (últimos 10) si mes actual roto.
  - `repair*()` pure + backup antes; `detect*Corrupt()` pure reusando `parse*`.
  - `clearScope` (`all`/`previous`/`current` / por año) = **mantenimiento que BORRA** meses pasados; NO reescribe meses pasados en operación normal. `delete_progress_path` meses vacíos.
  - **HONESTO:** "regenerar" REPARA SINTAXIS si los números sobreviven; **NO recupera contadores perdidos** (meses pasados sin copia + ring=10). No afirmar recuperación de datos.

==================== DECISIÓN REQUERIDA ====================

**undone-target** (undo/redo de repaso con `event.date` de mes pasado; ring=10 recent pero borde `event.date` mes anterior):
  (a) **RECOMENDADO:** `undone` se registra en el **mes actual**, no en `event.date`; `applied` de `event.date` (pasado) intacto; NO reescribe mes pasado. (ajustar `netReviewStats`.)
  (b) permitir actualizar SOLO `undone` en mes pasado (contradice pasado inmutable).
  (c) undo/redo solo válido para eventos del mes actual; no propagar a pasado.
**ELEGIDA: (a) `undone` mes actual; `applied` past intacto; NO reescribe pasado; ajustar `netReviewStats`.** `commitUndo`/`commitRedo` NO reescribir mes pasado inmutable.

==================== VERIFICACIÓN (tras cada paso) ====================

npx tsc --noEmit
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml --lib --locked
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --locked -- -D warnings
node scripts/check-doc-drift.mjs
git diff --check
app npm run dev sin pantallazo negro + sin errores consola

==================== FASE 0 PREPARACIÓN ====================
[x] F0.1 node/npm/cargo versiones
[x] F0.2 rama nueva feat/anillo-10-monthly
[x] F0.3 backup
[x] F0.4 baseline verde + app localhost sin pantallazo negro
[x] F0.5 limpio git checkout . && git clean -fd si roto
[x] F0.6 tracking

==================== FASE 1 ANILLO DE 10 ====================
[x] F1.1 REVIEW_RING_LIMIT=100->10
[x] F1.2 appendReviewRing/normalizeRing slice(-10) intactos; LRU updatedAt
[x] F1.3 comentarios 100->10
[x] F1.4 test "al añadir el 101..." usar REVIEW_RING_LIMIT; r-N presente; r-0 ausente; no hardcode r-100
[x] F1.5 test "101 repasos->100"->"->10"; toHaveLength(100)->(10)
[x] F1.6 tsc+test verde; review-progress.ts sin tocar
[x] F1.7 ring = fuente undo/redo; rebuildStacks desde ring; app lee ring + copia valores; no escribir fuera del ring

==================== FASE 2 BACKEND RUST MONTHLY ====================
[ ] F2.1 NO borrar comandos planos hasta monthly verde; PERO no usarlos como fuente
[x] F2.2 validate_progress_relative_path permitir `.sinnotas/progress/{focus|reviews}/<YYYY>/<MM>.txt` (01..12, sin .., \0, ://, abs); conservar rutas exactas; (ya hecho)
[x] F2.3 write_progress_file atomic + create_dir_all; NO crear dirs en frontend
[x] F2.4 6 #[tauri::command]: load/save/append_{focus,review}_stats_monthly (+ registrados; + runtime test crea fichero + roundtrip + merge + no toca plano; + TS invoke test) (ya hecho)
[x] F2.5 formato interno idéntico; monthly solo cambia ruta
[x] F2.6 reusar merge_text; (append sobre mes actual; past no se reescribe)

==================== FASE 3 FRONTEND PURO ====================
[x] F3.1 monthly-stats.ts puro (sin fs/require/Tauri): getFocusMonthPath, getReviewMonthPath, parse/serialize*Monthly, filterDaysByMonth, monthKeyOf; reusar parse/serialize plano (ya hecho)
[x] F3.2 *MonthlyCmd -> invoke Rust (ya hecho)
[x] F3.3 tests puros (ya hecho)
[x] F3.4 tsc+test

==================== FASE 4 FUENTE MONTHLY ÚNICA + PASADO INMUTABLE ====================
(precondición: elegir undone-target; F2+F3 verdes; NO espejo)

**read:** 
[x] F4.1 `read_review_stats` (mismo nombre) = merge(all `.sinnotas/progress/reviews/*/*.txt`) + serialize; NO leer flat; vacío si no hay monthly; mismo tipo
[x] F4.2 focus `read_focus_stats` = merge(all `focus/*/*.txt`); NO `focus-stats.txt`

**write (SOLO mes actual):**
[x] F4.3 `write_review_stats` = particionar `ReviewStats.days` por `YYYY-MM`, pero ESCRIBIR SOLO mes actual; merge atómico por mes actual; NO `REVIEW_STATS_PATH`; NO tocar meses pasados
[x] F4.4 focus `write_focus_stats` = SOLO `focus/<YYYY>/<MM-current>.txt`; NO flat
[x] F4.5 append*Monthly solo mes actual (si se usa); no reescribir pasado

**store (NO espejo):**
[x] F4.6 `ReviewProgressStore`: `repo.saveStats` -> escribir SOLO mes actual monthly; `readReviewStatsCmd`/`writeReviewStatsCmd` sin renombrar; `incrementReviewStats` intacto devuelve ReviewStatsFile
[x] F4.7 ELIMINAR `mirrorMonthly` + `saveStatsMonthly` espejo aditivo (redundante con fuente monthly); NO `catch{}` silencioso; `saveStats`+`saveRing`+rollback intactos
[x] F4.8 `pomodoro` recordFocus -> `saveFocusStatsMonthlyCmd` SOLO mes actual; writeFocusStatsCmd no como fuente; NO `saveFocusStatsWeb` flat; web monthly
[x] F4.9 `record`, `commitUndo`, `commitRedo`: evento del ring(10); app copia valores ring; `applied` past intacto; `undone` mes actual (undone-target=a); rollback solo memoria + mes actual; NO reescribe mes pasado

**clearScope = mantenimiento:**
[x] F4.10 `clear_review_scope`/`clearScope`/`clearStats`/`clearFocusScope` sobre monthly; borrar meses pasados; NO reescribir meses pasados; `delete_progress_path` vacíos; NO flat; NO tocar ring (excepto purgeFSRS ring card o clearScope ring)
[x] F4.11 paridad mobile review-progress compartido + mobile; tsc+test+build; (no afirmar click-test runtime hasta probar app Tauri real)

**no migración:**
[x] F4.12 versión sin liberar no requiere migrar usuarios; script one-shot separado si se actualiza desde plano; NO runtime auto-migración

**analytics:**
[x] F4.13 `getStatsCounters`, `readYearStats`, `buildReviewAnalyticsFromStats`, `filterReviewStatsScope`, `netReviewStats`, render focus no necesitan cambios si `loadStats` devuelve todo desde monthly; ajustar `netReviewStats` por undone-target=a (neto GLOBAL: `max(0, Σapplied − Σundone)`; `undone` en mes actual, `applied` en mes pasado)

-------------------- FASE 4: IMPLEMENTACIÓN Y VERIFICACIÓN --------------------
Implementación ( Rama `feat/anillo-10-monthly` ):
- Rust: `VaultStorage::list_progress_files`; `merge_monthly_stats_in_storage` (lee TODOS los mensuales con merge máximo, plano ignorado); `write_monthly_stats_in_storage` (filtra días por `YYYY-MM` y sobrescribe atómicamente SOLO el mes pedido); `delete_monthly_scope_in_storage` (borra meses por ámbito, limpia dirs de año vacíos); `read/write_review_stats` y `read/write_focus_stats` migrados a mensual; `clear_review_stats_scope` nuevo (stats sin ring); `clear_review_scope`/`clear_focus_scope` sobre mensual; `current_month_progress_path` acota `save/append_*_monthly` al mes actual; `delete_progress_path` acepta rutas mensuales y dirs de año; `review_ring::LIMIT` 100→10 en Rust.
- TS: `ReviewStatsRepository.saveStats(stats, at)` y `PomodoroStore.recordFocus` pasan `year`/`month` LOCALES al comando (evita desfase UTC en frontera de mes); se elimina `mirrorMonthly`, `saveStatsMonthly`, `saveReviewStatsMonthlyWeb` y el `catch{}` del espejo; `record`/`commitUndo`/`commitRedo` ya no escriben espejo; `undone` y `applied` de redo se contabilizan en el mes actual (`event.date` intacto en el ring); `clearStats` usa `clear_review_stats_scope` (no toca ring). Web: fuente mensual en `localStorage` para review y focus, con merge al leer y overwrite del mes actual al escribir.
- Decisión de diseño: el merge máximo ocurre AL LEER (todos los meses) y la escritura sobrescribe solo el mes presente; así el rollback de memoria + mes actual sí restaura la escritura (un merge-max en escritura no podría deshacer un incremento).
- Textos visibles de Ajustes (index.html + i18n es/en/zh + desktop/mobile) actualizados a `.sinnotas/progress/{reviews,focus}/YYYY/MM.txt`; se evitan `< >` en claves i18n porque el parser HTML las parte (falló `i18n-coverage.test.ts` y se corrigió).
- Sin migración: no hay lectura ni escritura de archivos planos de stats en runtime; los comandos planos de stats se conservan solo como nombres (ahora apuntan a monthly).

Verificación ejecutada (tras FASE 4, 2026-12-03):
- npx tsc --noEmit → OK
- npm test → 122 archivos / 1008 pruebas, 0 fallos (base: 121 / 1003)
- npm run build → OK
- cargo test --manifest-path src-tauri/Cargo.toml --lib --locked → 170 pasadas, 1 ignorada (base: 166 + 1 ignorada)
- cargo fmt --all -- --check → OK
- cargo clippy --locked -- -D warnings → OK
- node scripts/check-doc-drift.mjs → sin desvío (índice estructure actualizado)
- git diff --check → OK
- NO verificado: click-test runtime en app Tauri real (queda para F5/F6). No se afirma verificación de UI.

==================== FASE 5 MANTENIMIENTO Ajustes Desktop+Mobile ====================
[x] F5.1 detect*Corrupt pure reusando parse; {file,status ok/corrupt/missing}; scan `.sinnotas/progress/{focus|reviews}/*/*.txt` + ring; sintaxis
[x] F5.2 regenerar si sintaxis rompe: repair* pure; re-serializar `this.ring`(10); reescribir header+líneas válidas; recomputar mes actual; regenerar reciente(10); backup antes; NO recuperar datos perdidos
[x] F5.3 UI Ajustes>Mantenimiento Desktop + Mobile; verificar runtime; separar de compilación
[x] F5.4 clearScope/purge por mantenimiento borra pasado; no reescribe pasado
[x] F5.5 HONESTO: regenera sintaxis si números sobreviven; no recupera contadores perdidos

--- Eliminación total del átomo de progreso (petición añadida en FASE 5) ---

-------------------- FASE 5: IMPLEMENTACIÓN Y VERIFICACIÓN --------------------
[x] F5.6 Eliminar de `#flashcard-review-tools` (Desktop) la tarjeta «Progreso» completa: `#flashcard-points-badge`, `#flashcard-growth-tree` y sus `aria-label`; dejar solo Pomodoro y Actividad.
[x] F5.7 Eliminar el render y los datos del átomo en `desktop.ts`: `renderProtonStage`, `renderElementStage`, `renderMoleculeStage`, `updateFlashcardProgressTree`, `progressStageLabel`, `updateFlashcardProgressPanel`, el campo `points` y las refs; sin llamadas colgantes.
[x] F5.8 Eliminar `src/periodic-elements.ts` + su test, el CSS `.focus-tree`/`.atom-*`/`.mol-*` y `#flashcard-points-badge`, y ajustar la grid de 3 a 2 tarjetas (sin hueco ni scroll duplicado).
[x] F5.9 Limpiar i18n/textos del átomo (`puntos para el átomo de progreso`, `Progreso de repasos`, `Protón`, `atomProgressMatch`) y verificar que Mobile sigue sin implementación propia; comprobar en claro/oscuro.

--- Notas honestas FASE 5 ---
- F5.1 `src/editor/progress-maintenance.ts` puro: `detectProgressCorruption`, `statusOf`, `repairProgressFile`, reusando `parseReviewStats`/`parseFocusStats`/`parseReviewRing`; estados `ok|corrupt|missing`; recorre mensuales + ring.
- F5.2 backend Rust `list_progress_files_cmd`, `repair_monthly_stats_file`, `repair_review_ring_file` (reescritura EXACTA tras validar, no merge); `repairProgressFile` re-serializa cabecera + líneas válidas + recalcula + recorta ring a 10; recomputar mes actual; rollback de backup en memoria; "separar de compilación" = no corre en build, solo bajo Ajustes>Mantenimiento.
- F5.3 UI Desktop (Ajustes>Avanzado>Mantenimiento `#btn-detect-progress-corruption`/`#btn-repair-progress-corruption` + `#progress-maintenance-status`, i18n es/en/zh) y Mobile (`data-action=detect-progress|repair-progress`, `#mobile-progress-maintenance-status`); verificado en runtime WEB (no click-test Tauri).
- F5.4 clearScope/purge de mantenimiento borra pasado sin reescribirlo (ver F4 + `scope_delete_removes_only_matching_months`).
- F5.5 honesto: regenera sintaxis si los números sobreviven; NO recupera contadores perdidos (texto visible + documentación).
- F5.6–F5.9 eliminación total del átomo de progreso: quitada tarjeta `#flashcard-growth-tree`/`#flashcard-points-badge`; borradas `renderProtonStage`, `renderElementStage`, `renderMoleculeStage`, `updateFlashcardProgressTree`, `progressStageLabel`, `updateFlashcardProgressPanel`, campo `points`, `src/periodic-elements.ts` + test; CSS `.focus-tree`/`.atom-*`/`.mol-*`/`.focus-tree-panel`; grid 3→2; i18n `puntos para el átomo de progreso`/`Progreso de repasos`/`Protón`/`atomProgressMatch`. Panel=Pomodoro+Actividad (verificado claro/oscuro, sin nodos de átomo). Mobile no tenía implementación propia.

Verificación ejecutada (tras FASE 5, 2026-12-04):
- npx tsc --noEmit → OK
- npm test → 123 archivos / 1011 pruebas, 0 fallos
- npm run build → OK
- cargo test --lib --locked → 170 pasadas, 1 ignorada
- cargo fmt --all -- --check → OK ; cargo clippy --locked -- -D warnings → OK
- node scripts/check-doc-drift.mjs → sin desvío ; git diff --check → OK
- runtime web: panel 2 tarjetas; detect→'Archivos corruptos: 1'; repair→'Archivos regenerados: 1' + archivo regenerado; sin errores de consola; claro/oscuro OK. NO verificado click-test Tauri real (F6).

==================== FASE 6 VERIFICACIÓN FINAL ====================
npx tsc --noEmit ; npm test ; npm run build
cargo test ... --lib --locked ; cargo fmt --all -- --check ; cargo clippy --locked -- -D warnings
node scripts/check-doc-drift.mjs ; git diff --check
[x] F6.1 app web localhost sin pantallazo negro; verificado 1130 nodos + sin errores de FASE; 1 aviso preexistente de imagen de flashcard en demo web; NO click-test Tauri. app localhost sin pantallazo negro + sin errores consola
[x] F6.2 no require('fs')/require("fs") en src/ no require('fs')/require("fs") en src/
[x] F6.3 no renombrar increment* a void; no comando sin Rust (nuevos list_progress_files_cmd/repair_* registrados); no formato incompatible no renombrar increment* a void; no comando sin Rust; no formato incompatible
[x] F6.4 no reescribir meses pasados; no escribir plano; no espejo mirrorMonthly (+ excepción honesta: mantenimiento regenerar/clearScope; recordFocus SOLO mes actual; write_*_stats filtra y escribe solo mes actual) no reescribir meses pasados; no escribir plano; no espejo mirrorMonthly
[x] F6.5 git sin .bak ni temporales; diff --check limpio; no se comitea por petición git limpio; no .bak; sin temporales
[x] F6.6 ring=10 verificado (TS+Rust); fuente monthly verificada (tsc+tests+cargo runtime+app web); NO se afirma full runtime Tauri click-test; honesto ring=10 verificado; fuente monthly verificada (tsc+tests+cargo runtime+app); NO afirmar full runtime Tauri click-test si no se hizo; honesto

--- Verificación FASE 6 (ejecutada, 2026-12-04) ---
- npx tsc --noEmit → OK
- npm test → 123 archivos / 1011 pruebas, 0 fallos
- npm run build → OK (un warning preexistente seed-occlusion en vite, no de esta fase)
- cargo test --manifest-path src-tauri/Cargo.toml --lib --locked → 170 pasadas, 1 ignorada
- cargo fmt --all -- --check → OK ; cargo clippy --locked -- -D warnings → OK
- node scripts/check-doc-drift.mjs → sin desvío ; git diff --check → OK
- F6.2 `grep require('fs')` → ninguno
- F6.3 comandos Tauri nuevos con implementación Rust + wrapper; increment* intactos; formato v1 + R3 + 24 bins + ring=10
- F6.4 `mirrorMonthly` ausente; sin escrituras a `REVIEW_STATS_PATH`/`FOCUS_STATS_PATH`; `write_review_stats`/`write_focus_stats`/`recordFocus` solo mes actual (además `recordFocus` usa hora actual no `at`); pasado intacto
- Runtime web verificado. **No** se hizo click-test en app Tauri real: no se afirma F6.1 plenamente.

==================== FASE 7 DOCUMENTACIÓN ====================
[x] F7.1 docs/FORMATO-REPASOS.md: fuente monthly única; pasado inmutable; solo mes actual se sobrescribe; ring=10; no plano; no espejo; mantenimiento regenerar; undone-target; formato intacto; sin JSON sin C1/R2 sin SINNOTAS-REVIEW-LOG
[x] F7.2 check-doc-drift
[x] F7.3 skills estructure/calidad-pruebas/verificacion-manual + mantenimiento

--- FASE 7 ejecutada (2026-12-04) ---
- F7.1 `docs/FORMATO-REPASOS.md`: fuente monthly única; pasado inmutable; solo mes actual; ring=10; no plano; no espejo `mirrorMonthly`; mantenimiento regenerar + clearScope; undone-target=(a) + neto global; formato intacto; sin JSON sin C1/R2 sin SINNOTAS-REVIEW-LOG.
- F7.2 `node scripts/check-doc-drift.mjs` → sin desvío.
- F7.3 `estructure`, `calidad-pruebas` (recuentos 1011/123 + 170), `verificacion-manual`, `mantenimiento-skills` sincronizadas; `docs/SinNotas.md` registra FASE 4-7; `mirrorMonthly`/`periodic-elements` retirados del índice + HISTORICAL.

==================== FORMATO INTACTO ====================
SINNOTAS-FOCUS-STATS:v1 + date|deviceId|focusSeconds|completedSessions|0/0,1/0,...
SINNOTAS-REVIEW-STATS:v1 + date|deviceId|applied|undone|0/0/0,1/0/0,...
SINNOTAS-REVIEW-RING:v1 + R3|id|updatedAt|...
(monthly solo cambia RUTA en disco; mes actual mutable; pasado inmutable; app lee ring + copia)
