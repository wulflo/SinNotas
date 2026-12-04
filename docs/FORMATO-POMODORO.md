# Formato de Pomodoro — stats de enfoque y estado compartido

Contratos de texto plano de `.sinnotas/progress/`. Sustituyen a los shards
JSON `.sinnotas/progress/focus/YYYY-MM.json` y a las preferencias
`sinnotas-pomodoro-*` como fuente de estado compartido. No hay JSON.

## A. `focus-stats.txt`

Cabecera:

```text
SINNOTAS-FOCUS-STATS:v1
```

Una línea por fecha y dispositivo:

```text
2026-12-03|dev-7f3a|5400|3|0/0,1/0,...,8/600,...,9/4800,...,23/0
```

Campos separados por `|`:

1. `date`: fecha local `YYYY-MM-DD`.
2. `deviceId`: identificador opaco de instalación (`dev-*`), sin `|`.
3. `focusSeconds`: total de segundos de enfoque del día.
4. `completedSessions`: sesiones completadas del día.
5. 24 bins separados por `,`; cada bin es `hora/segundos`, con la hora en orden
   `0..23`.

Reglas:

- `focusSeconds` debe coincidir con la suma de los 24 bins. Si no coincide, el
  archivo está corrupto y no se reescribe.
- **Sin identidad de tarjeta ni de nota**: no se admite `cardId`, `pageId`,
  ruta ni texto.
- **Merge por máximo** por dispositivo, fecha y hora; también el máximo de
  sesiones. Sincronizar dos veces es idempotente.
- Tope: 5 MB y 50.000 líneas; error visible si se supera, sin truncado.
- `filterFocusStatsScope()` devuelve lo que sobrevive a `all`, `previous` o
  `current` (mismo criterio que repasos).

## B. `pomodoro-state.txt`

Cabecera:

```text
SINNOTAS-POMODORO-STATE:v1
```

Una sola línea:

```text
2026-12-03T18:04:12.000Z|dev-7f3a|dev-7f3a|focus|running|2026-12-03T18:00:00.000Z|1500|1250|4|2026-12-03T18:04:12.000Z
```

Campos en orden:

| Campo | Contenido |
| :--- | :--- |
| `updatedAt` | Última escritura ISO. |
| `deviceId` | Dispositivo que escribió el estado. |
| `ownerDeviceId` | Dispositivo propietario de la sesión. |
| `phase` | `focus`, `short-break` o `long-break`. |
| `status` | `idle`, `running` o `paused`. |
| `startedAt` | ISO del inicio; vacío cuando está `idle`. |
| `durationSeconds` | Duración total de la fase. |
| `remainingSeconds` | Restante entero (segundos completos) en el momento del heartbeat. |
| `sessionIndex` | Índice de la sesión. |
| `heartbeatAt` | Último latido ISO. |

Reglas:

- **Último escritor gana** por `updatedAt`; en empate, el `heartbeatAt` más
  reciente.
- **Heartbeat viejo:** si `heartbeatAt` tiene más de 12 h, el estado se
  considera `idle`, se limpia `startedAt` y `remainingSeconds` vuelve a
  `durationSeconds`. Evita sesiones zombis.
- Solo el `ownerDeviceId` incrementa `focus-stats.txt`; los demás leen y
  pintan la barra. Mobile puede tomar el control al iniciar/pausar: escribe su
  `deviceId` como propietario.
- `pomodoroProgress(state, now)` devuelve `0..1`. En `running` descuenta el
  tiempo transcurrido desde el heartbeat; en `paused` usa
  `remainingSeconds`; en `idle` o con heartbeat viejo devuelve `0`.
- Un archivo corrupto devuelve `{ ok: false, error }` y no se reescribe.
