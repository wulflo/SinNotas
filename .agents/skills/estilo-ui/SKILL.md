---
name: Estilo UI
description: Revisar que los menúes desplegables, selectores de fecha y botones nuevos o modificados de SinNotas conserven la estética visual de la app (temas, tipografía, padding, altura, foco y visibilidad con `hidden`); usar al añadir controles, al revisar diffs de UI, o cuando el usuario diga que un botón es demasiado pequeño, que la letra se ve desigual o que aparecen campos fantasma.
---

# Estilo UI — revisión de controles

Propósito: evitar que aparezcan controles con el estilo del sistema operativo o desalineados con el resto de la app. **Revisa y reporta**; no cambies código de aplicación salvo que te lo pidan explícitamente.

## Checklist obligatorio

1. **Selectores desplegables**
   - Todo `<select>` nuevo debe pasar por `migrateSelect(select)` de `src/views/custom-select.ts`. Nunca dejar un `<select>` nativo visible: su menú depende del SO.
   - Si se escribe `select.value` por código (restauración, sincronización), llamar siempre a `syncCustomSelect(select)` justo después. Lo mismo al cambiar `select.hidden`: `sync()` replica el atributo en el botón, y `style.css` impone `[hidden] { display:none !important }` porque las reglas de autor con `display` (`.custom-select`, `.font-option-btn`, paneles) ganan al `[hidden]` del navegador. Caso real: el ámbito de borrado de logs aparecía en el diálogo de «Abrir Repaso» porque el botón migrado seguía visible aunque el `<select>` estuviera `hidden`.
   - Comprobar que el `<select>` original sigue siendo la fuente de verdad y que el evento `change` sigue llegando al manejador existente.
   - Esto también aplica a los `<select>` que se montan dentro de diálogos (p. ej. `#app-dialog-scope` del borrado de logs por año): el diálogo se desmonta y se vuelve a montar, así que hay que migrarlo en el arranque y llamar a `syncCustomSelect()` al fijar su valor al abrirlo; si no, aparece el desplegable nativo del SO con otro estilo. El menú personalizado se crea en `<body>` con `z-index:2300`, por debajo del velo (`2500`): `custom-select.ts` le sube a `3400` si el select está dentro de `.m3-scrim`/`.bib-modal-backdrop` y lo abre hacia arriba para que no sobresalga de la tarjeta ni tape los botones.
   - Revisar la lista de `migrateSelect(...)` en `desktop.ts` (bloque «selector personalizado») y los módulos con vistas propias (`bibliography-view.ts`, etc.).

2. **Entradas de fecha y otros controles nativos**
   - `input[type="date"]` y similares deben incluirse explícitamente en las reglas de `.settings-row input[type="..."]` de `src/style.css` y en la capa `material-aero.css`; si no, el navegador aplica su font/padding.
   - Ajustar también `::-webkit-calendar-picker-indicator` con `filter` por tema (el tema oscuro es el predeterminado, sin `data-theme`).

3. **Variables y temas**
   - Usar solo tokens `--ls-*` (y `--md-*`/`--ma-*` en la capa Aero). Prohibidos colores hexadecimales fijos en componentes nuevos.
   - Verificar con `data-theme="light"` (tema claro) y sin atributo (tema oscuro).
   - Verificar los estilos visuales `data-visual="lino"` y `data-visual="dracula"`: neutralizan Aero y pueden sobrescribir `background`, `border-radius` o `box-shadow`.
   - Si un tema redefine una superficie (p. ej. `--ls-kanban-card-bg`), la regla base debe leer la variable, no un color fijo.
   - Los SVG generados (p. ej. los nudos del quipu) usan `color-mix(in srgb, var(--heatmap-ink) N%, transparent)` en vez de colores literales; el anillo lleva `stroke-width` y opacidad bajos para que el trazo se vea suave en los seis estilos/temas.

4. **Tipografía, padding y foco**
   - Regla base en `style.css`: `button { font: inherit; font-size: var(--ls-font-size-control); line-height: 1.25 }`. Los `<button>` no heredan fuente del UA; sin esto caen en Arial 13,33 px mientras sus vecinos usan 15–18 px (medido: 29 botones de Flashcards pasaron a la familia del sistema y a un solo tamaño de 15 px). `--ls-font-size-control` = `calc(13px * var(--ls-font-scale, 1))`. Las reglas específicas pueden ampliar el tamaño, pero no dejar px sueltos por conjunto.
   - Padding coherente con `.settings-row input`, `.font-option-btn` y `.custom-select` (aprox. 6–10 px verticales).
   - **Altura de botones: usar siempre la escala `--ls-control-height-sm|md|lg`** (`32 / 40 / 46 px`, definida en `:root` de `style.css`). `sm` para iconos, pestañas, selects y toolbars compactos; `md` para botones de acción; `lg` para diálogos y editor de tarjeta. No escribir alturas sueltas por conjunto: antes convivían 26, 28, 32, 34, 40 y 46 px y los iconos de la tarjeta quedaban en 26 px (medido en Flashcards). Al añadir un grupo de botones, reutiliza los tokens y comprueba el resultado con `getBoundingClientRect()`.
   - Si un contenedor se oculta con `element.hidden = true`, su CSS debe incluir `<selector>[hidden] { display:none }`: un `display:flex` de clase gana al `[hidden]` del navegador y deja campos fantasma (caso real: `.card-editor-field`).
   - `box-sizing: border-box` cuando haya `width`/`height` fijos; si no, el borde ensancha el control y el icono se recorta.
   - `:focus-visible` con `outline` o `box-shadow` en color de acento; `:hover` con `--ls-bg-hover` o `--ls-accent-subtle`.

5. **Toolbars y agrupación**
   - Agrupar acciones por contexto (insertar / mover / borrar) con separadores, como en `createTableToolbar` (`desktop.ts`).
   - Un toolbar de edición va en flujo normal, encima del contenido; nunca `position:absolute` tapando celdas.
   - El toolbar de tablas se muestra **solo mientras una celda está seleccionada** y usa
     `width: fit-content` + `flex-wrap: nowrap` con `overflow-x:auto`: una sola fila aunque falte ancho.
   - Objetivos táctiles de al menos 28–44 px.

6. **Verificación final**
   - `npx tsc --noEmit` y `npm test`.
   - Si el cambio afecta a símbolos documentados, actualizar la skill `estructure`.

## Referencias rápidas

| Qué | Dónde |
| :--- | :--- |
| Escala de altura de controles | `src/style.css` `:root` (`--ls-control-height-sm/md/lg`) y su uso en `.btn-icon`, `.font-option-btn`, `.btn-primary`, `.flashcard-tab`, `.card-editor-*` y `.table-toolbar-button` |
| Tipografía de controles | `src/style.css` `button { font: inherit; font-size: var(--ls-font-size-control) }` y token `--ls-font-size-control` en `:root` |
| Implementación del dropdown | `src/views/custom-select.ts` (`CustomSelect`, `migrateSelect`, `syncCustomSelect`) |
| Tokens y temas | `src/style.css` (`--ls-*`), `src/material-aero.css`, `src/theme-lino.css`, `src/theme-dracula.css` |
| Reglas de controles | `src/style.css` (SETTINGS DROPDOWN, CustomSelect, settings inputs) |
| Flashcards | Los botones de `.flashcards-container` aclaran su fondo en tema claro y usan superficie de tema/borde de acento tenue en oscuro; el fondo de `#view-flashcards` depende de `data-visual` (Aero halo de acento, Lino transparente, Dracula `--md-tertiary`). |
| Sidebar de Ajustes | La barra vertical se normaliza con tokens: superficie única con borde completo, pestañas sin borde, sin puntos de colores fijos ni `box-shadow: inset` tipo borde izquierdo; pestaña activa con `--ls-accent-subtle` y texto `--ls-accent`, contraste correcto en claro/oscuro y en los tres estilos visuales. Ideas: M3 Navigation Rail y shadcn/ui `SidebarMenuButton`. |
| Quipu y Pomodoro | Los nudos son `<rect>` con `rx` pequeño (bordes suaves), ancho 15 × alto 9,6 y cordel dibujado solo en los huecos; el centro de `.pomodoro-clock` es `transparent` y lo define solo el aro de bolitas. El reloj del panel tiene ancho acotado `--pomodoro-clock-width: 220px` y `margin-inline:auto`; el `::before` usa el mismo ancho para que las bolitas no se estiren con el panel. El contorno es una **píldora ovalada** (`border-radius:999px`) con 34 cuentas repartidas por el perímetro mediante una máscara SVG embebida, sin mosaico ni esquinas duplicadas. Cada cuenta va **rellena con el degradado de modo/verde** del repaso; el centro de la píldora sigue transparente. El panel del Pomodoro conserva el `padding:16px` común (títulos alineados con Actividad y Progreso) y lo que se reparte es el espacio entre elementos: reloj con `margin:26px auto`. Los cuatro controles del Pomodoro son botones de icono de 32 px con `gap:6px` y el mismo estilo que los del panel superior de Flashcards. |
| Ejemplo de toolbar agrupado | `desktop.ts` → `createTableToolbar` |
| Mapa de estilos | skill `estructure` → `references/Estructure.md` §11.3 |
