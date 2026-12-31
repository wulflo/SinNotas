# Controles de la interfaz — estética y tokens

Referencia de la skill `diseno-visual` (antes skill independiente `estilo-ui`).
Propósito: evitar controles con el estilo del sistema operativo o desalineados
con el resto de la app. **Revisa y reporta**; no cambia código de aplicación
salvo petición explícita.

## Editor de oclusiones en Mobile (APK)

El diálogo `[data-occlusion-editor]` de `src/mobile/review-app.ts` es la readaptación responsive del editor de **Desktop** (`src/desktop.ts`), no un menú distinto: mismas capacidades (herramientas, modo, agrupar/desagrupar, selección múltiple) y mismos tokens de altura/tipografía. El `<select data-occlusion-mode>` también pasa por `migrateSelect()`/`syncCustomSelect()`. Tanto el toolbar como el pie Cancelar/Guardar (`.oc-footer-btn`) usan `--ls-control-height-sm` (32 px) y `--ls-font-size-control`: no hay píldoras de 52 px en este editor. La paridad se comprueba con `src/editor/occlusion-editor-contract.test.ts`: al añadir una capacidad en un editor, el test falla hasta que exista en el otro.

## Iconos tokenizados y color de acento

Los iconos de barras y toolbars (editor de oclusiones, Flashcards, acciones de la nota y headbar) usan SVG en `currentColor` con los tokens `--ls-icon-size-sm/md/lg` y las alturas `--ls-control-height-sm/md/lg`. En **Desktop** (`style.css`) los tamaños son 14/17/20 px × `--ls-font-scale`; en **Mobile** (`mobile.css`) el puente los fija en 16/18/24 px sin escala. El reposo aplica `color-mix(in srgb, var(--ls-accent) 55%, var(--ls-text-muted))`; `:hover`/`:focus-visible`/`.active` pasan a `var(--ls-accent)` puro. No se definen colores hexadecimales nuevos; la delete-page conserva su rojo explícito por semántica. Reglas en `style.css`: `.oc-icon-btn`, `.oc-footer-btn` y el bloque «Iconos de las barras de Flashcards y de la nota».

Al convertir un botón de glyph a icono: mantener `id`, `class`, `title`, `aria-label` y `data-i18n`; **no asignar `textContent`/`innerText` desde JS** (caso real: `btn-flashcard-focus`). Si el botón tiene texto cambiante, envolver el texto en un `<span id=...>` y actualizar solo ese span (caso: `#image-occlusion-save-label`).

**Regla dura**: todos los iconos de la app son SVG vectoriales tokenizados
(`currentColor`). Nunca iconos a color: ni emoji, ni PNG/WebP, ni fuentes de
iconos multicolor. Un estado que necesita dos formas (p. ej. ojo abierto /
ojo tachado) se resuelve con dos SVG del mismo trazo y grosor, alternando su
visibilidad, no con un icono de color. Los emoji existentes se migran al tocar
su componente.

## Checklist obligatorio

1. **Selectores desplegables**
   - Todo `<select>` nuevo debe pasar por `migrateSelect(select)` de `src/views/custom-select.ts`. Nunca dejar un `<select>` nativo visible: su menú depende del SO.
   - Si se escribe `select.value` por código (restauración, sincronización), llamar siempre a `syncCustomSelect(select)` justo después. Lo mismo al cambiar `select.hidden`: `sync()` replica el atributo en el botón, y `style.css` impone `[hidden] { display:none !important }` porque las reglas de autor con `display` (`.custom-select`, `.font-option-btn`, paneles) ganan al `[hidden]` del navegador. Caso real: el ámbito de borrado de logs aparecía en el diálogo de «Abrir Repaso» porque el botón migrado seguía visible aunque el `<select>` estuviera `hidden`.
   - Comprobar que el `<select>` original sigue siendo la fuente de verdad y que el evento `change` sigue llegando al manejador existente.
   - Esto también aplica a los `<select>` que se montan dentro de diálogos (p. ej. `#app-dialog-scope` del borrado de logs por año): el diálogo se desmonta y se vuelve a montar, así que hay que migrarlo en el arranque y llamar a `syncCustomSelect()` al fijar su valor al abrirlo; si no, aparece el desplegable nativo del SO con otro estilo. El menú personalizado se crea en `<body>` con `z-index:2300`, por debajo del velo (`2500`): `custom-select.ts` le sube a `3400` si el select está dentro de `.m3-scrim`/`.bib-modal-backdrop` y lo abre hacia arriba para que no sobresalga de la tarjeta ni tape los botones.
   - Revisar la lista de `migrateSelect(...)` en `desktop.ts` (bloque «selector personalizado») y los módulos con vistas propias (`bibliography-view.ts`, etc.).

2. **Entradas de fecha y otros controles nativos**
   - `input[type="date"]` y similares deben incluirse explícitamente en las reglas de `.settings-row input[type="..."]` de `src/style.css`; si no, el navegador aplica su font/padding.
   - Ajustar también `::-webkit-calendar-picker-indicator` con `filter` por tema (el tema oscuro es el predeterminado, sin `data-theme`).

3. **Variables y temas**
   - Usar solo tokens `--ls-*` (y `--md-*`/`--ma-*` en la capa tema). Prohibidos colores hexadecimales fijos en componentes nuevos.
   - **Sidebar (Desktop)**: la divisoria estructural del panel es de 2 px `--ls-divider-color` (la misma del rail de Ajustes); el resto de líneas en reposo —divisoria del header, buscador, mosaico de navegación, «Vault local» y enlaces de soporte— usan `--ls-border-color` en `style.css`. El pie (`.sidebar-footer`) **no** lleva divisoria superior: `border-top: 0` (ni la reintroducen las reglas de `#app` ni la capa de `--ls-divider-color`). Los estados hover/foco sí pueden subir al acento (`--md-primary`), pero no los bordes base.
   - Verificar con `data-theme="light"` (tema claro) y sin atributo (tema oscuro).
   - Si un tema redefine una superficie (p. ej. `--ls-kanban-card-bg`), la regla base debe leer la variable, no un color fijo.
   - Los SVG generados (p. ej. los nudos del quipu) usan `color-mix(in srgb, var(--heatmap-ink) N%, transparent)` en vez de colores literales; el anillo lleva `stroke-width` y opacidad bajos para que el trazo se vea suave en ambos modos (claro/oscuro).
   - **Superficie Mobile**: `src/mobile/review-app.ts` importa `mobile.css` pero **no** `style.css` ni las hojas de tema, así que `--ls-*` / `--md-*` no existen en esa build. `mobile.css` define un **puente** en `:root` que deriva esos tokens de `--mobile-*` (`--md-primary: var(--mobile-accent)`, `--md-outline-variant: var(--mobile-border)`, `--ls-icon-size-sm/md/lg`, `--ls-control-height-sm/md`, `--ls-font-size-control`). Si aparece un borde `0px none` o un tamaño `auto` en Mobile, sospecha de un token sin puente: `var(--md-primary, var(--ls-accent))` sin `--ls-accent` definido es inválido y **no usa el fallback**. Caso real: «Editar tarjeta» perdió su borde hasta que se añadió el puente.

4. **Tipografía, padding y foco**
   - Regla base en `style.css`: `button { font: inherit; font-size: var(--ls-font-size-control); line-height: 1.25 }`. Los `<button>` no heredan fuente del UA; sin esto caen en Arial 13,33 px mientras sus vecinos usan 15–18 px (medido: 29 botones de Flashcards pasaron a la familia del sistema y a un solo tamaño de 15 px). `--ls-font-size-control` = `calc(13px * var(--ls-font-scale, 1))`. Las reglas específicas pueden ampliar el tamaño, pero no dejar px sueltos por conjunto.
   - Padding coherente con `.settings-row input`, `.font-option-btn` y `.custom-select` (aprox. 6–10 px verticales).
   - **Altura de botones: usar siempre la escala `--ls-control-height-sm|md|lg`** (`32 / 40 / 46 px`, definida en `:root` de `style.css`). `sm` para iconos, pestañas, selects y toolbars compactos; `md` para botones de acción; `lg` para diálogos y editor de tarjeta. No escribir alturas sueltas por conjunto: antes convivían 26, 28, 32, 34, 40 y 46 px y los iconos de la tarjeta quedaban en 26 px (medido en Flashcards). Al añadir un grupo de botones, reutiliza los tokens y comprueba el resultado con `getBoundingClientRect()`.
   - **Cierre de diálogo**: el botón × de una cabecera de diálogo lleva la clase `.dialog-close` (objetivo táctil `--ls-control-height-md` de 40 px) y el icono es un SVG tokenizado, nunca el glifo `×`. Los cierres compactos de fila/chip pueden seguir en `sm` (32 px).
   - Si un contenedor se oculta con `element.hidden = true`, su CSS debe incluir `<selector>[hidden] { display:none }`: un `display:flex` de clase gana al `[hidden]` del navegador y deja campos fantasma (caso real: `.card-editor-field`). Igual para `.all-pages-property-picker-results` en el buscador de propiedades del diálogo de filtros de «Todas las páginas».
   - `box-sizing: border-box` cuando haya `width`/`height` fijos; si no, el borde ensancha el control y el icono se recorta.
   - `:focus-visible` con `outline` o `box-shadow` en color de acento; `:hover` con `--ls-bg-hover` o `--ls-accent-subtle`.

5. **Toolbars y agrupación**
   - Agrupar acciones por contexto (insertar / mover / borrar) con separadores, como en `createTableToolbar` (`desktop.ts`).
   - Un toolbar de edición va en flujo normal, encima del contenido; nunca `position:absolute` tapando celdas.
   - El toolbar de tablas se muestra **solo mientras una celda está seleccionada** y usa `width: fit-content` + `flex-wrap: nowrap` con `overflow-x:auto`: una sola fila aunque falte ancho.
   - Objetivos táctiles de al menos 28–44 px.

6. **Verificación final**
   - `npx tsc --noEmit` y `npm test`.
   - Si el cambio afecta a símbolos documentados, actualizar la skill `estructure` y ejecutar `node scripts/check-doc-drift.mjs` (ver `mantenimiento-skills/references/SINCRONIZACION.md`).
   - Editor de nota Mobile (F6.2): `.mobile-page-block-render` y `.block-editor-rendered` deben crecer con el contenido (`overflow:visible`, `word-break:break-word`); `.mobile-page-block-input` usa auto-grow con `overflow-y:hidden`; `.block-children` aplica la sangría. El `<img>` de `block.type === "image"` lleva `.mobile-page-image`, pero `.block-image-preview-text` solo está definido en `style.css` y Mobile no lo carga: darle estilo propio en `mobile.css` si se usa.

## Referencias rápidas

| Qué | Dónde |
| :--- | :--- |
| Escala de altura de controles | `src/style.css` `:root` (`--ls-control-height-sm/md/lg`) y su uso en `.btn-icon`, `.font-option-btn`, `.btn-primary`, `.flashcard-tab`, `.card-editor-*` y `.table-toolbar-button` |
| Tipografía de controles | `src/style.css` `button { font: inherit; font-size: var(--ls-font-size-control) }` y token `--ls-font-size-control` en `:root` |
| Implementación del dropdown | `src/views/custom-select.ts` (`CustomSelect`, `migrateSelect`, `syncCustomSelect`) |
| Tokens y temas | `src/style.css` (`--ls-*`, `--md-*`, `--ma-*`) |
| Reglas de controles | `src/style.css` (SETTINGS DROPDOWN, CustomSelect, settings inputs) |
| Sidebar de Ajustes | Rail vertical de iconos; la regla canónica vive en `ESTILOS-DESKTOP.md` §2: transparente, divisoria derecha de 2 px `--ls-divider-color` (igual que la del ribbon principal) y activo relleno de acento. |
| Quipu y Pomodoro | Los nudos del quipu son `<rect>` con `rx` pequeño, ancho 15 × alto 9,6 y cordel solo en los huecos. La píldora del Pomodoro ya **no** usa `conic-gradient` ni máscara SVG: las 34 cuentas se generan en `src/views/pomodoro-beads.ts` (reparto por longitud de arco en cápsula 220×58) y se tiñen de forma **escalonada** con `renderPomodoroBeads()`. No mezclar rojo y verde en sRGB: daba marrón y parecía "más rojo". Paletas: enfoque rojo→verde, progresivo azul→verde, descanso verde→rojo. Los seis controles van en dos filas de 3 (acciones: Iniciar/Pausa, Reiniciar, Saltar; fases: Enfoque, D. corto, D. largo) y en una fila con panel ancho; los de fase solo **preparan** el bloque. Los SVG de `.pomodoro-actions .font-option-btn` usan `--ls-icon-size-md`, `currentColor` y acento en reposo (55 % mezclado con `--ls-text-muted`), hover/foco/activo; `Saltar` desactivado en modo progresivo. Los botones de `mobile-pomodoro-row` siguen la misma regla con los tokens puenteados de `mobile.css`, radio 10 px y altura `--ls-control-height-sm`; son **solo icono** con `--ls-icon-size-lg` (24 px) y conservan `aria-label`/`title` en los seis, con play/pausa intercambiándose por `hidden`. |
| Ejemplo de toolbar agrupado | `desktop.ts` → `createTableToolbar` |
| Mapa de estilos | skill `estructure` → `references/Estructure.md` §11.3 |

## Protocolo de controles sin borde («new buttons», PNB)

Para botones, menús desplegables y cuadros de búsqueda nuevos la superficie es
el control: **sin borde ni sombra**, con contraste por fondo. El mismo criterio
vale para contenedores: se distinguen por superficie (`--ls-bg-primary`,
`--ls-bg-secondary`, `--ls-bg-tertiary`), no por borde ni sombra; el borde queda
para divisores estructurales (rail de Ajustes, tabla) y semántica (peligro).

La implementación canónica es la capa PNB al final de `style.css`:
`--pnb-surface` (fondo del contenedor inmediato), `--pnb-fill` (30 % de acento
en claro, 22 % en oscuro), `--pnb-fill-hover` (+10 puntos) y `--pnb-text`.
Mobile no carga `style.css`: no tiene `--pnb-*` y conserva sus reglas de
sección (`ESTILOS-MOBILE.md`).

1. **Reposo limpio**: `border: 0; box-shadow: none; outline: none` en el control.
2. **Contraste por superficie**, no por contorno:
   - Campos (buscador, input): superficie hundida `--md-surface-container-low`.
   - Acciones (botones): `color-mix(in srgb, var(--ls-accent) var(--pnb-fill),
     var(--pnb-surface, var(--ls-bg-primary)))`; hover con `--pnb-fill-hover`;
     activo/seleccionado con acento pleno y `--ls-accent-foreground`.
   - Evitar fondos translúcidos que se fundan con la tarjeta.
3. **Quitar la apariencia nativa** de los inputs (`appearance: none;
   -webkit-appearance: none`) y sus decoraciones (`::-webkit-search-*`).
4. **Revisar el contenedor**: el marco visible puede ser un `<label>` o wrapper
   con borde/fondo de la capa de tema. Comprobar la cadena con
   `getComputedStyle` y limpiar también el ancestro.
5. **Foco sin anillo**: feedback con cambio de fondo (`--pnb-fill-hover`) o el
   caret; si hace falta accesibilidad extra, `outline` solo en
   `:focus-visible`, nunca un borde permanente.
6. **Excepciones**: bordes semánticos de peligro, separadores de tabla, muestras
   de color y controles con contrato visual propio (tarjetas de repaso,
   superficie de sección Mobile).
7. **Mismo contraste en la misma familia**: todos los controles de una barra o
   grupo usan el mismo nivel de relleno (`--pnb-fill`); no mezclar superficie
   neutra con relleno de acento entre botones vecinos.
8. **Relleno derivado del contenedor inmediato**: `--pnb-surface` es el fondo
   del ancestro que pinta la superficie (sidebar, barra de Flashcards, tarjeta,
   panel de referencias…), no un color global. La base es `--pnb-fill` (30 %
   claro / 22 % oscuro) y `--pnb-fill-hover` (+10 puntos). Cualquier excepción se
   mide y se anota junto al selector; las ya fijadas:
   - elemento secundario de una familia PNB: `calc(var(--pnb-fill) / 2)` (mazo
     inactivo, tarjeta de backlink);
   - contenedor ya oscuro en tema oscuro (herramientas de la tarjeta de
     Flashcards): 18 % en reposo y 26 % en hover, porque el acento pesa de más;
   - `--pnb-surface` puede ser a su vez un tinte (panel de referencias: 10 % de
     acento sobre `--ls-bg-primary`).
   Si el contraste no se percibe, sube el porcentaje solo tras medir: en claro
   ~32 %; en oscuro no pases de ~32 % para no deslumbrar.
9. **Nunca esquinas rectas**: botones, iconos-botón, desplegables y campos de
   búsqueda llevan radio (mínimo `--ma-radius-sm`, habitual `--ma-radius-md`).
   Un control cuadrado se considera error de protocolo.
10. **Texto de controles con contraste AA**: el texto y los iconos sobre relleno
    de acento usan `--pnb-text` =
    `color-mix(in srgb, var(--ls-accent) 55%, var(--ls-text-title))` (acento
    mezclado con el color de texto del tema) para alcanzar 4.5:1. Los estados
    sólidos (activo, expandido) conservan el texto de contraste
    `--ls-accent-foreground` (fallback `--md-on-primary`). Esta capa va al final
    de `style.css` y su presupuesto de `!important` lo vigila
    `src/css-budget.test.ts`.
**Acento por sección**: los tokens `--pnb-*` derivan de `--section-accent`, no de un acento global: cada vista fija su variante de tono en `style.css` (`--ls-section-hue-1|2|3|4`, rotaciones OKLCH que conservan luminosidad y croma) y `--pnb-text` se mezcla con ella. `--ls-accent` queda como fallback fuera de las vistas. Nunca escribir un tono literal.

11. **Verificación**: `borderTopWidth: 0px`, `boxShadow: none`,
    `appearance: none`, fondo distinto del contenedor, texto ≥ 4.5:1, en claro
    y oscuro.

### Una sola barra de scroll por diálogo/panel

**No crear contenedores con `overflow: auto/scroll` anidados dentro de un
diálogo o panel que ya se desplaza.** Un subcontenedor con scroll propio:

- recorta los desplegables (`position: absolute`) que abren hacia abajo o
  arriba y los corta aunque quede espacio visible en el diálogo;
- compite con la barra general (varias barras, una gruesa junto al borde);
- obliga a medir `scrollParent` y a abrir los menús hacia arriba como parche.

Regla práctica:

- El diálogo/modal (o el panel lateral) es el **único** contenedor con
  `overflow-y: auto` y una `max-height`; el contenido interno (listas,
  maestro-detalle, grupos, formularios) usa `overflow: visible` y crece con el
  contenido. La barra general aparece solo cuando el conjunto no cabe en la
  ventana.
- Excepción: una lista virtualizada o con miles de filas (necesita ventana
  propia por rendimiento, p. ej. `virtual-list.ts`); en ese caso los menús que
  de ella salgan deben renderizarse en `document.body` con posición fija, no
  dentro del contenedor recortado.
- Si un desplegable absoluto queda cerca del borde del scroll principal, ábrelo
  hacia el lado con espacio (patrón `opens-upward`), pero no añadas un segundo
  scroll para «ahorrar» espacio vertical: en un diálogo el espacio sobrante se
  reparte mejor dejando crecer el contenido y desplazando el conjunto.

Caso real: el diálogo de Filtros de Todas las páginas tenía `.all-pages-filters-main`
con `overflow-y: auto` dentro del modal; el autocompletado de propiedades se
truncaba y mostraba una segunda barra. Se eliminó el scroll interno y el modal
pasó a ser el único desplazamiento.
