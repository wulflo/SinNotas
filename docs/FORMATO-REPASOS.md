# Formato de repasos — stats anónimas y ring de 100

Contratos de texto plano de `.sinnotas/progress/`. No hay JSON, ni bloques
`SINNOTAS-REVIEW-LOG`, ni compatibilidad con `C1`/`R2`. Markdown sigue siendo la
fuente de verdad de las tarjetas y de FSRS; estos archivos solo guardan
estadísticas y el historial acotado de deshacer/rehacer.

## A. `review-stats.txt`

Cabecera:

```text
SINNOTAS-REVIEW-STATS:v1
```

Una línea por fecha y dispositivo:

```text
2026-12-03|dev-7f3a|5|2|0/0/0,1/0/0,...,8/2/0,9/0/1,10/3/1,...,23/0/0
```

Campos separados por `|`:

1. `date`: fecha local `YYYY-MM-DD`.
2. `deviceId`: identificador opaco de instalación (`dev-*`), sin `|`.
3. `applied`: total de repasos aplicados del día.
4. `undone`: total de repasos deshechos del día.
5. 24 bins separados por `,`; cada bin es `hora/aplicados/deshechos`, con la
   hora en orden `0..23`.

Reglas:

- `applied` y `undone` son contadores PN: solo crecen, nunca se decrementan.
- Los totales deben coincidir con la suma de los 24 bins. Si no coinciden, el
  archivo está corrupto y no se reescribe.
- **Sin identidad de tarjeta**: no se admite `cardId`, `pageId`, `blockId`,
  ruta ni texto. Esas claves son un bug en este archivo.
- **Merge multi-dispositivo:** máximo por dispositivo, fecha y hora. El neto se
  calcula por hora como `max(0, applied − undone)` y se suma por dispositivo;
  sincronizar dos veces es idempotente.
- Tope: 5 MB y 50.000 líneas. Si se supera, se devuelve error visible; no se
  trunca en silencio.
- Un archivo corrupto devuelve `{ ok: false, error }` y conserva los bytes
  originales. No se normaliza ni se reescribe.

## B. `review-ring.txt`

Cabecera:

```text
SINNOTAS-REVIEW-RING:v1
```

Una línea por repaso, con prefijo `R3`:

```text
R3|id|updatedAt|at|date|deviceId|pageId|blockId|cardId|rating|fingerprint|before|after|state
```

Campos:

| Campo | Contenido |
| :--- | :--- |
| `id` | Identificador inmutable del repaso. |
| `updatedAt` | Última modificación ISO; resuelve duplicados. |
| `at` | Instante ISO del repaso original. |
| `date` | Fecha local `YYYY-MM-DD`. |
| `deviceId` | Dispositivo que originó el evento. |
| `pageId` | Identidad de la nota, no su ruta. |
| `blockId` | Identidad del bloque. |
| `cardId` | Identidad de la tarjeta (`fc-*`). |
| `rating` | Valoración FSRS `1..4`. |
| `fingerprint` | Huella estable de la tarjeta, sin texto; puede ir vacía. |
| `before` | Snapshot FSRS anterior. |
| `after` | Snapshot FSRS posterior. |
| `state` | `applied` o `undone`. |

Los campos se escapan con barra invertida (`\|`, `\\`, `\;`, `\n`, `\r`). Los
snapshots usan el formato compacto:

```text
card-s=1.2;card-d=5;card-s-fast=0.96;card-reps=2;card-lapses=0;last-reviewed=...;interval-days=3;ease-factor=2.5;due-date=...;card-state=2;card-learn-step=1
```

Solo se escriben los campos presentes. `before` vacío representa una tarjeta
sin programación (primer repaso).

Reglas:

- **Máximo 100 ids.** Al añadir el 101 se descarta el más antiguo por
  `updatedAt`/`at`. El archivo nunca supera 1 MB.
- **Dedupe por `id`:** gana el `updatedAt` mayor. Si hay empate, gana el `at`
  mayor, después `state=undone` y, por último, el contenido determinista.
- **Undo/redo:** deshacer actualiza el mismo `id` a `state=undone` y
  `undone++` en stats; rehacer lo vuelve a `state=applied` y `applied++`. El
  neto nunca resta `applied`.
- Una línea inválida o ambigua invalida el archivo completo: se devuelve error
  y **no se reescribe**.
- Escritura completa atómica (temporal + rename) con lock de escritura.

## C. Ámbitos de borrado

`filterReviewStatsScope()` y `filterReviewRingScope()` devuelven lo que
**sobrevive** al borrado:

| Ámbito | Borra | Conserva |
| :--- | :--- | :--- |
| `all` | Todo | Nada |
| `previous` | Años anteriores a `year` | El año `year` y posteriores |
| `current` | Solo el año `year` | El resto |

Borrar estadísticas no toca FSRS. Reiniciar FSRS solo purga del ring los
eventos de ese `cardId` (`purgeReviewRingCards`); el historial numérico es real
y no se rebobina.

## D. Errores tipados

`parseReviewStats()` y `parseReviewRing()` no lanzan. Devuelven:

```ts
{ ok: true, stats | ring }
{ ok: false, error: { code, message, line? } }
```

Códigos: `too-large`, `too-many-lines`, `too-many-events`, `bad-header`,
`unsupported-version`, `invalid-line`. La UI debe mostrar el error y abstenerse
de guardar hasta que el archivo se repare o se borre explícitamente.
