# Formato de repasos — stats anónimas mensuales y ring de 10

Contratos de texto plano de `.sinnotas/progress/`. No hay JSON, ni bloques
`SINNOTAS-REVIEW-LOG`, ni compatibilidad con `C1`/`R2`. Markdown sigue siendo la
fuente de verdad de las tarjetas y de FSRS; estos archivos solo guardan
estadísticas y el historial acotado de deshacer/rehacer.

## Fuente de verdad única (FASE 4)

Persistente = **estadísticas mensuales**; ya NO hay archivo plano ni espejo.

- Repasos: `.sinnotas/progress/reviews/<YYYY>/<MM>.txt`
- Enfoque: `.sinnotas/progress/focus/<YYYY>/<MM>.txt`
- Formato interno **idéntico** (`SINNOTAS-REVIEW-STATS:v1` /
  `SINNOTAS-FOCUS-STATS:v1` + líneas `date|...`); solo cambia la ruta en disco.
- Ring de **10 entradas** para undo/redo en la **caché local de la app**
  (`app_data_dir()/review/<huella>/ring.json` o `localStorage` v2); no se usa
  como stats. `.sinnotas/progress/review-ring.txt` es legacy de migración.
- `.sinnotas/progress/review-stats.txt` y `.sinnotas/progress/focus-stats.txt`
  **no se leen ni se escriben**. No hay espejo `mirrorMonthly`; no se combina
  plano + mensual.

**Lectura:** `read_review_stats` / `read_focus_stats` fusionan TODOS los
mensuales con merge máximo por dispositivo/fecha/hora y devuelven el mismo tipo;
vacío si no hay mensuales. El plano se ignora. `loadStats` recarga desde
mensuales.

**Escritura:** `write_review_stats` / `write_focus_stats` particionan por
`YYYY-MM` pero **escriben SOLO el mes actual** (presente local del frontend,
`year`/`month` explícitos) con sobrescritura atómica por archivo.
Los comandos planos conservan el nombre pero ya apuntan a mensuales. No se
reescribe ningún mes pasado; `recordFocus` también escribe solo el mes actual
(hora actual, no `at`).

**Pasado inmutable / presente mutable:**

- Meses pasados (`<YYYY>/<MM>.txt` anteriores al mes actual + meses antiguos del
  año presente): append-only, no se sobrescriben ni se recomputan; no se tocan
  salvo **mantenimiento** (`clearScope` borra, `repair*` regenera sintaxis).
- Se sobrescribe SOLO el mes actual; merge al leer + escritura atómica.
- Rollback solo memoria + mes actual; nunca se reescribe un mes pasado.

**undone-target = (a):** `undone` se contabiliza en el **mes actual**, no en
`event.date`; `applied` de `event.date` (pasado) intacto; `commitUndo`/
`commitRedo` no reescriben pasado. El `event.date`/hora del ring se preserva.
`netReviewStats` es **neto global** `max(0, Σapplied − Σundone)`, no por bin,
porque `undone` puede caer en otro mes/día que su `applied`. Sin migración en
runtime; script one-shot separado si se actualiza desde plano.

## A. Líneas de estadísticas (formato intacto)

Cabecera:

```text
SINNOTAS-REVIEW-STATS:v1
```

```text
SINNOTAS-FOCUS-STATS:v1
```

Una línea por fecha y dispositivo:

```text
2026-12-03|dev-7f3a|5|2|0/0/0,1/0/0,...,8/2/0,9/0/1,10/3/1,...,23/0/0
```

Repaso (`SINNOTAS-REVIEW-STATS:v1`), campos `|`:

1. `date`: fecha local `YYYY-MM-DD`.
2. `deviceId`: identificador opaco (`dev-*`), sin `|`.
3. `applied`: total de repasos aplicados del día.
4. `undone`: total de repasos deshechos del día.
5. 24 bins `,`; cada bin `hora/aplicados/deshechos`, hora `0..23`.

Enfoque (`SINNOTAS-FOCUS-STATS:v1`): `date|deviceId|focusSeconds|completedSessions|0/0,1/0,...,23/0`;
`focusSeconds` = suma de los 24 bins; `completedSessions` aparte.

Reglas:

- `applied` y `undone` son contadores PN: solo crecen, nunca se decrementan.
- Los totales deben coincidir con la suma de los 24 bins; si no, corrupto y no
  se reescribe. En enfoque, `focusSeconds` debe cuadrar con los bins.
- **Sin identidad de tarjeta**: no `cardId`, `pageId`, `blockId`, ruta ni texto.
- **Merge multi-dispositivo:** máximo por dispositivo, fecha y hora; sincronizar
  dos veces es idempotente.
- Tope por archivo 5 MB / 50.000 líneas; error visible, sin truncar en silencio.
- Un archivo corrupto devuelve `{ ok: false, error }`, conserva los bytes
  originales; no se normaliza ni se reescribe automáticamente. El mantenimiento
  (§F) puede regenerarlo bajo petición explícita.

## B. Ring de deshacer/rehacer (JSON local) y `review-ring.txt` legacy

### Ring actual (`ReviewRingFile` v2)

Vive en la **caché local del dispositivo**, nunca en la bóveda:

- Tauri: `app_data_dir()/review/<huella>/ring.json`, con `read_review_ring_cache` /
  `write_review_ring_cache` (escritura atómica, máx. 1 MB).
- Web / Mobile web: `localStorage["sinnotas-review-ring-v2:<bóveda>"]`.

```json
{ "version": 2, "events": [ { "id": "…", "updatedAt": "…", "at": "…", "date": "YYYY-MM-DD",
  "deviceId": "…", "pageId": "…", "blockId": "…", "cardId": "fc-…", "rating": 3,
  "cardFingerprint": "…", "before": { "card-s": 1.2 }, "after": { "card-s": 2.4 },
  "state": "applied" } ] }
```

Máximo 10 eventos. Dedupe por `id`/`updatedAt`, empate `at`, luego `undone`.
Un archivo corrupto se ignora con aviso (no bloquea el repaso) y no se reescribe
al leer.

### `review-ring.txt` (legacy, solo lectura)

Se importa una sola vez a la caché si esta no existe; después no se vuelve a
escribir. Cabecera `SINNOTAS-REVIEW-RING:v1`. Una línea por repaso, prefijo `R3`,
14 campos:

```text
R3|id|updatedAt|at|date|deviceId|pageId|blockId|cardId|rating|fingerprint|before|after|state
```

| Campo | Contenido |
| :--- | :--- |
| `id` | Identificador inmutable del repaso. |
| `updatedAt` | Última modificación ISO; resuelve duplicados. |
| `at` | Instante ISO del repaso original. |
| `date` | Fecha local `YYYY-MM-DD`. |
| `deviceId` | Dispositivo que originó el evento. |
| `pageId` / `blockId` / `cardId` | Identidad, no ruta; `cardId` `fc-*`. |
| `rating` | FSRS `1..4`. |
| `fingerprint` | Huella estable sin texto; puede ir vacía. |
| `before` / `after` | Snapshots FSRS anterior/posterior. |
| `state` | `applied` o `undone`. |

Escapes `\| \\ \; \n \r`. Snapshots compactos `clave=valor;...`. Campos vacíos
= sin dato. **No `C1`/`R2`, no JSON.**

Reglas:

- **Máximo 10 ids** (`REVIEW_RING_LIMIT`, Rust `review_ring::LIMIT=10`): al
  añadir el 11 se descarta el más antiguo por `updatedAt`/`at`. ~1 KB.
- **Dedupe por `id`:** gana `updatedAt` mayor; empate `at` mayor; luego
  `state=undone`; luego contenido determinista.
- Undo/redo lee del ring y copia sus valores (`rebuildStacks`, `commitUndo`,
  `commitRedo`): solo se deshace/rehace sobre los últimos 10. Deshacer pone
  `state=undone`; rehacer `state=applied`. Con undone-target=a, `undone++`/
  `applied++` van al mes actual; `applied` original no se toca.
- Línea inválida invalida el archivo completo: error, **no se reescribe**.
- `applied` y `undone` PN separados; el neto nunca resta `applied`.
- Escritura atómica (temporal + rename) con lock `REVIEW_PROGRESS_WRITE_LOCK`.
- Un archivo de ring corrupto no se sobrescribe silenciosamente; §F regenera
  bajo petición (re-serializa `ring`, ≤10).

## C. Ámbitos de borrado (mantenimiento)

`clear_review_scope` / `clear_review_stats_scope` / `clear_focus_scope` /
`clearScope` / `clearStats` / `clearFocusScope`. `filterReviewStatsScope` /
`filterReviewRingScope` / `filter_scope` devuelven lo que **sobrevive**:

| Ámbito | Borra | Conserva |
| :--- | :--- | :--- |
| `all` | Todo | Nada |
| `previous` | Años anteriores a `year` | El año `year` y posteriores |
| `current` | Solo el año `year` | El resto |

En mensuales, el ámbito **elimina** los archivos de mes afectados vía
`delete_progress_path` (y limpia directorios de año vacíos); **nunca reescribe
un mes pasado** en operación normal. `clearStats` no toca ring/FSRS/Pomodoro;
`clearScope` puede además purgar ring; reiniciar FSRS solo purga del ring los
eventos de ese `cardId` (`purge_review_ring_cards`); el histórico numérico no se
rebobina. Borrar estadísticas no toca notas ni propiedades FSRS.

## D. Errores tipados

`parseReviewStats`, `parseFocusStats`, `parseReviewRing` no lanzan. Devuelven:

```ts
{ ok: true, stats | ring }
{ ok: false, error: { code, message, line? } }
```

Códigos: `too-large`, `too-many-lines`, `too-many-events`, `bad-header`,
`unsupported-version`, `invalid-line`. La UI muestra el error y no guarda hasta
reparar o borrar explícitamente. **No `catch{}` silencioso** en `saveStats` /
`saveRing`: si la escritura mensual falla se **reporta error**; `saveStats` /
`saveRing` + rollback intactos; rollback solo memoria + mes actual. "No se rompe
si el mensual falla" = error visible; la recuperación es §F.

## E. Comandos Rust (mensuales)

Rutas `.sinnotas/progress/{reviews,focus}/<YYYY>/<MM>.txt`, mes `01..12`, año 4
dígitos; sin `..`, `\0`, `://`, abs; `validate_progress_relative_path` conserva
rutas exactas; escritura atómica + `create_dir_all`. Formato interno idéntico.

Fuente mensual (mismo nombre, ya no plano):
`read_review_stats`, `write_review_stats(contents, year, month)`,
`read_focus_stats`, `write_focus_stats(contents, year, month)`.
Ring `read_review_ring`, `write_review_ring`. Borrado `clear_review_scope`,
`clear_review_stats_scope`, `clear_focus_scope`, `purge_review_ring_cards`.

Navegación puntual de solo lectura (cualquier mes) para mantenimiento:
- `load_focus_stats_monthly(year, month)`
- `load_review_stats_monthly(year, month)`

Las escrituras van por `write_*_stats` (merge por mes actual); no hacen falta
comandos `save`/`append` mensuales. TS puro `src/editor/monthly-stats.ts`:
`filterDaysByMonth(days, 'YYYY-MM')`. Wrappers `read/write...Cmd`,
`load*MonthlyCmd` (solo lectura), `clearReviewStatsScopeCmd`. Web equivalente en
`localStorage` mensual.

## F. Mantenimiento (Ajustes > Mantenimiento; Desktop + Mobile; separado de compilación)

**Regenerar si la sintaxis se rompe.** `parse → ok:false → reescribir limpio`.

- `detectProgressCorruption` / `statusOf` puros reusando `parse*`; estado
  `{ file, status: ok|corrupt|missing }`; escanea
  `.sinnotas/progress/{focus|reviews}/*/*.txt` + ring; sintaxis.
- `repairProgressFile` / `repair*` puros; **backup antes** (copia original,
  restaura si falla); **no `catch{}` silencioso**. Comandos Rust
  `list_progress_files_cmd`, `repair_monthly_stats_file`,
  `repair_review_ring_file` (reescritura exacta tras validar, no merge).
- Ring corrupto: re-serializar `ring` (≤10). Mensual corrupto: reescribir
  cabecera + líneas válidas; **mes actual** recomputa `applied`/`undone` + 24
  bins del mes; regenerar reciente (últimos 10) si mes actual roto.
- `clearScope` (`all`/`previous`/`current`/por año) = mantenimiento que **BORRA**
  meses pasados; no reescribe pasado en operación normal; `delete_progress_path`
  meses vacíos; no toca ring (excepto purge FSRS ring-card o clearScope ring).
- **No migración** de usuarios (versión sin liberar); script one-shot separado
  si se actualiza desde plano; no auto-migración runtime. No escribir plano; no
  `.bak` persistentes; no temporales.
- **Honesto:** "regenerar" REPARA SINTAXIS si los números sobreviven; **NO
  recupera contadores perdidos** (meses pasados sin copia + ring=10). No se
  afirma recuperación de datos. No se afirma click-test runtime Tauri si no se
  hizo.

## FORMATO INTACTO

```text
SINNOTAS-FOCUS-STATS:v1 + date|deviceId|focusSeconds|completedSessions|0/0,1/0,...
SINNOTAS-REVIEW-STATS:v1 + date|deviceId|applied|undone|0/0/0,1/0/0,...
SINNOTAS-REVIEW-RING:v1 + R3|id|updatedAt|...
```

mensual solo cambia RUTA en disco; mes actual mutable; pasado inmutable; app lee
ring + copia. Sin JSON. Sin `C1`/`R2`. Sin `SINNOTAS-REVIEW-LOG`. Sin plano.
Sin espejo `mirrorMonthly`.
