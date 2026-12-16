# Estilos de la superficie Desktop

Referencia de la skill `diseno-visual`. Se consulta por sección: busca el nombre de
la sección o del selector. La superficie Desktop vive en `src/desktop.ts` (DOM y
estado), `src/style.css` (estilos base y componentes), `index.html` (DOM maestro)
y las hojas por área (`src/pdf.css`, `src/bibliography.css`).

Índice: §0 fundamentos · §1 shell y layout · §2 sidebar · §3 headbar · §4 editor de
bullets · §5 propiedades de la nota · §6 todas las páginas · §7 flashcards ·
§8 ajustes · §9 vistas restantes · §10 diálogos y menús · §11 ecuaciones ·
§12 reglas transversales · §13 cosas que no se tocan.

---

## §0 Fundamentos y tokens

| Qué | Dónde / regla |
| :--- | :--- |
| Tokens base | `style.css` `:root`: colores `--ls-*`, tipografía, anchos de sidebar/página, alturas `--ls-control-height-sm/md/lg` (32/40/46), iconos `--ls-icon-size-sm/md/lg`, `--ls-font-size-ui/control`, `--ls-radius-*` y `--ma-*` |
| Tema | Oscuro por defecto (sin `data-theme`); claro con `data-theme="light"` |
| Capa de tema | Reglas bajo `:root:is([data-theme], :not([data-theme]))` (y variantes) que redefinen superficies y componentes; suelen tener más especificidad que las reglas base |
| Estilo visual | Estilo «Simple» (paleta y radios propios); otros estilos se cargan como capas de tema |
| Hue del acento | `--ls-accent-hue-1/2` = `oklch(from var(--ls-accent) l c calc(h ± N))` (N = 12) para evitar monotonía sin hex nuevos |
| Tipografía | `--ls-font-size-ui`, `--ls-font-size-control` (13 px × escala), familia por `data-font` |
| Regla base de botones | `button { font: inherit; font-size: var(--ls-font-size-control) }`; ojo con el orden: un `font: inherit` posterior resetea el tamaño |
| Protocolo PNB | Al final de `style.css`: `--pnb-surface`, `--pnb-fill` (30 % claro / 22 % oscuro), `--pnb-fill-hover`, `--pnb-text`; reglas en `CONTROLES.md` → «Protocolo de controles sin borde» |
| Scrollbars | `*` fija `scrollbar-width: thin` y `scrollbar-color: var(--ls-accent) transparent`; contenedores concretos pueden ocultarlas o devolver `auto` para controlar los pseudo-elementos por eje |

## §1 Shell y layout

| Elemento | Selector | Estilo / regla |
| :--- | :--- | :--- |
| Contenedor raíz | `#app` | Flex; cabecera + cuerpo con sidebar y main |
| Sidebar izquierda | `#app .sidebar-left` | Superficie neutra `--visual-sidebar-bg`; divisoria derecha de 2 px `--ls-divider-color`; ancho tokenizado y redimensionable; colapsable a rail (`is-collapsed`). El pie no lleva divisoria superior (`border-top: 0`) |
| Main | `.main-container` | `overflow: hidden`; las vistas van en `.view-panel.active-view` |
| Vistas | `#view-editor`, `#view-all-pages`, `#view-flashcards`, `#view-graph`, `#view-pdf`, `#view-bibliography`, `#view-kanban`, `#view-journals`, `#view-productivity` | Cada panel controla su scroll; no duplicar scrollbar con la tarjeta interior |
| Headbar | `.headbar` | Botones de navegación e historial; la miga con el nombre de la nota está oculta (`display:none`) |
| Controles de ventana | `.window-controls` | Mismo borde que la navegación de sidebar (token de acento mezclado) |

## §2 Sidebar izquierda (Desktop)

- `#app .sidebar-left`: superficie neutra, divisoria derecha de 2 px `--ls-divider-color`, sin tinte de acento en la superficie.
- Mosaico de navegación `.nav-item`: 9 vistas + Ajustes; iconos tokenizados; estado activo con acento. El rayo identifica Productividad, y Flashcards/Bibliografía/Tareas/Productividad van agrupadas. Productividad y Ajustes forman el grupo anclado a la esquina inferior (`margin-top:auto` en Productividad). Los helpers `::after` se muestran al pasar el ratón y al enfocar con teclado (`:focus-visible`), y el riel no recorta (`overflow:visible`).
- Pestañas de icono Recientes/Fijadas/Buscar (`.sidebar-panel-tab`, rejilla de 3) con migración del valor antiguo `index` → `pinned`; la búsqueda omnibar vive en su propio panel `#sidebar-search-panel`, con scroll propio. Los helpers de las pestañas se muestran al enfocar (el rail de Ajustes usa el mismo patrón).
- Árbol de notas `.vault-tree-page`: la nota activa usa `box-shadow: inset 3px 0 0 var(--ls-accent)`; las **fijadas** se distinguen por negrita + icono de acento, nunca por color de texto ni opacidad.
- Estado vacío: `.sidebar-empty-hint` da una pista en vez de dejar un hueco mudo.
- Botón de colapso en la esquina (`#btn-toggle-sidebar-corner`) y atajo `Ctrl+B`.
- Resizer de ancho con token `--ls-sidebar-*`.
- En Ajustes, la navegación vertical es un *navigation rail* de iconos: sin superficie propia (transparente), con divisoria derecha de 2 px `--ls-divider-color` (mismo grosor y color que la del ribbon principal, `#app .sidebar-left`), pestañas sin borde, hover con `--ls-accent-subtle`, activo relleno de `--ls-accent` con texto e icono en `--ls-accent-foreground` (fallback `--md-on-primary`) y peso 650, y `:focus-visible` con `outline` de acento.

## §3 Headbar

- Botones de historial (`nav-history`) con borde 0 y altura de control.
- Píldora del Pomodoro: ancho de contenedor, radio tokenizado, fondo transparente con el aro de bolitas.
- Toggle de sidebar (`#btn-toggle-sidebar`) y controles de ventana con la misma familia visual.

## §4 Editor de bullets

| Elemento | Selector | Estilo / regla |
| :--- | :--- | :--- |
| Outliner | `.blocks-tree`, `.block-item`, `.block-row` | Filas con altura mínima, guías de sangría por `.block-children` (`border-left` de `--ls-guideline-color`) |
| Tirador | `.block-bullet-handle`, `.bullet-dot`, `.collapse-toggle` | 42 px de ancho; el bullet se centra con la imagen cuando la fila tiene imagen |
| Texto | `.block-editor` | Tamaño `--ls-font-size-editor` × escala; encabezados por `data-heading` con su escala |
| Selección | `.block-item.is-selected > .block-row` | Fondo `--ls-accent-subtle` (oscuro: acento al 26 %) |
| Imagen en bullet | `.block-row.has-image`, `.block-image-node`, `.block-image-preview-text` | Fila en `display:block`; imagen centrada con el bullet; el texto va debajo con `margin-left:42px`; selectores sin `>` cuando la imagen está dentro de `.block-image-line` |
| Tabla en bullet | `.markdown-block-table`, `.block-row.has-table` | Marcador centrado verticalmente; toolbar solo con celda seleccionada, una fila con `overflow-x:auto`; tabla `width:max-content`. Propiedades `--ls-table-border`, `--ls-table-bg`, `--ls-table-header-bg` |
| Menú de texto / slash / `[[…]]` / `{{query}}` | `.custom-context-menu`, `.slash-command-menu`, `.wikilink-autocomplete`, `.query-autocomplete` | Autocompletados propios (no nativos): `[[` con títulos del vault, query con buscador propio y máximo 8 sugerencias, menú `/` de comandos |
| Bloque `{{query}}` | `.query-result-container` | `width:fit-content`, `max-width:100%`, borde de acento mezclado; cabecera con resumen legible y contador; resultados como filas con icono; sin término muestra guía (Título/Propiedad/Enlace) y los resultados se amplían con «Mostrar más» |
| Pegado / imágenes | `pasteTextInputIntoEditor`, `insertImageFile` | El texto pegado entra como texto; las imágenes por el flujo de assets del vault |

## §5 Propiedades de la nota

- Panel `.page-properties` dentro de `#page-properties-container`, siempre presente en el editor.
- Filas gráficas `.property-row`: clave (fit-content, monoespaciada en acento), valor (fit-content), icono de papelera, «+ Añadir propiedad».
- Tipo inferido del valor: casilla solo para `yes/no/true/false/1/0/sí`; no hay botón que convierta (evitaría destruir valores).
- Sugerencias de valor del mismo campo: máximo 8, prefijo primero, menú propio.
- Se guarda al salir del campo o `Ctrl/Cmd+Enter`; Escape descarta; el YAML se valida antes de escribir y `pinned` se conserva aparte.
- Campos y botones con borde tokenizado, radio único y relieve interior; sin sombras de tarjeta.

## §6 Todas las páginas

| Elemento | Selector | Estilo / regla |
| :--- | :--- | :--- |
| Tabla | `.all-pages-table` | `table-layout:fixed`; divisores con `--ls-table-border`; filas cuadradas (sin radio en primera/última celda). Por defecto cada columna se ajusta a su contenido (fit-content) hasta que el usuario fija anchos (`widthsCustomized`) |
| Toolbar | `.all-pages-toolbar` | Botones e buscador sin caja: borde 0, fondo transparente, iconos en acento; placeholder tokenizado. Controles en `--ls-control-height-sm` |
| Columnas | `#all-pages-columns-button`, `.all-pages-columns-menu` | Menú ancla a la izquierda; lista columnas fijas y propiedades activas para ocultar/mostrar sin borrarlas |
| Filtro de propiedades | `#all-pages-property-filter-button`, `.all-pages-property-filter-chip` | Árbol booleano (grupos AND/OR anidados, hasta 4 niveles/100 nodos); «vista guardada» en selector de la toolbar; chip con borde de acento |
| Columnas de propiedad | `.all-pages-property-column-header` | Arrastrables para reordenar; tipo texto/checklist al crearlas; la checklist pinta casilla y escribe `yes/no` |
| Selección múltiple | `.all-pages-select-cell`, `#all-pages-selection-button` | Casilla por fila + acción «Añadir propiedad (N)» en lote |
| Acciones de fila | `.btn-table-action` | Iconos SVG tokenizados (exportar y borrar), sin emoji |
| Columnas de sistema | `tags`, `incoming`, `outgoing` | Chips acotados a una línea con desplegable si no caben; índice de enlaces una vez por render |
| Nueva nota | `#all-pages-new-note-button` | Pide nombre en diálogo propio, valida duplicados y conserva las propiedades del filtro activo |
| Contador | `#all-pages-count` | `1 página` / `N páginas` (singular solo con 1) |
| Paginación | `.table-pagination` | 50 filas por página; oculta con una sola página |

## §7 Flashcards (Desktop)

- Cabecera unificada: título fuera y centrado, pestañas Repasar/Explorador, contador junto a las pestañas y mazo/deshacer/rehacer/sincronizar/Focus a la derecha (`margin-left:auto`); se apila por `@container flashcards (max-width:700px)` sobre el content-box.
- Tarjeta `.flashcard-box`: una sola superficie con la cabecera, sin scroll interno (crece con el contenido; solo el zoom habilita pan); una tarjeta de 3 tipos: básica `#card`, cloze `==…==` u oclusión.
- Metadatos: `.flashcard-card-header-meta` con herramientas y badge FSRS en el mismo renglón; contexto de la nota/padre centrado y en texto plano; hueco de ~14 px hasta la pregunta.
- Calificaciones `.btn-fsrs` con la escala de alturas y colores por nota; píldora de Pomodoro y Actividad en el panel de productividad (quipu).
- Explorador: tabla densa de una fila por tarjeta, con columnas redimensionables (`--flashcard-explorer-columns`), cabecera ordenable y menú contextual tokenizado; selección múltiple con Ctrl/Cmd y Shift.
- Editor de tarjeta `#card-editor-overlay`: mismo patrón que `.mobile-editor-scrim[data-editor]` (cabecera y pie fijos, carril con `scrollbar-gutter:stable`, campos como cajas distinguibles con foco de 3 px de acento). `--ls-border` no existe: usar `--ls-border-color`.
- Editor de oclusión `#image-occlusion-overlay`: marquee, selección con Shift/Ctrl, agrupar, stage del tamaño exacto de la imagen pintada.
- Cinta anual: quipu (12 hilos, nudos rectangulares por semana) y ajuste «Ver año»; el estilo del heatmap ya no existe.

## §8 Ajustes

- Overlay `#settings-overlay` + menú `#settings-dropdown-menu` (desmontado al cerrar: repoblar al abrir).
- Tabs laterales tipo navigation rail (ver §2) y sub-pestañas en píldora `.settings-subtabs` con `--ls-settings-subtab-border-color`.
- Controles: `migrateSelect()` en todos los `<select>`; `syncCustomSelect()` tras fijar valores por código; fechas con reglas explícitas y `::-webkit-calendar-picker-indicator` por tema.
- Repaso: ajustes FSRS por mazo (retención, intervalo máximo, pasos, 34 pesos), límites diarios y umbral de sanguijuela, y «Recalcular propiedades» justo debajo.
- Tipografías en una fila (4 columnas), switch de tema con sol/luna (`role="switch"`), paleta de acento con radio de token y escala del activo.
- «Acerca de» sin párrafo de descripción; filas separadas por `--ls-settings-card-border-color`.
- Panel de progreso: mantenimiento con diálogos propios (no `window.confirm`).

## §9 Vistas restantes

- **Diarios**: calendario `.journal-calendar-*`, lista de diarios y paginador; el paginador se oculta si hay una sola página.
- **Grafo**: panel de nodos, preview con «Abrir nota», centrado por caja envolvente (`centerNodesInCanvas`), sin recentrar si el usuario hizo zoom/pan.
- **Kanban**: columnas con fondos `--ls-todo-bg/doing-bg/done-bg` (5 % claro / 4 % oscuro), sin vidrio; tarjetas con chip de fecha; paginador oculto con < 50 tareas. Los títulos de columna van en mayúsculas, peso 700 y el color de acento de su columna (`--kanban-accent`, el mismo del botón «Añadir tarea»). Las tarjetas se tiñen con ese acento (14 %; 8 % en tema claro) sobre la superficie, y los chips de origen/vencimiento usan texto primario sobre fondo neutro al 12 % para contrastar.
- **PDF**: lector con split, capturas, texto seleccionado, toolbar; scroll y split por `--mobile...` no aplica, tokens `--ls-*`.
- **Bibliografía**: modal de metadatos con `.bib-modal-backdrop`, custom select con z-index elevado.
- **Documentos**: lista de PDFs y dropzone.
- **Productividad**: dos tarjetas (Pomodoro + Actividad) con humo de acento al ~5 % y helpers uniformes; el quipu es la cinta anual. La cabecera de la vista lleva la píldora **Ver estadísticas**, que abre Ajustes › Enfoque › Estadísticas.

## §10 Diálogos y menús

- Diálogos propios `.app-dialog.m3-surface`, `#card-editor-overlay`, `#image-occlusion-overlay`, `#shortcuts-modal-overlay`, `#history-modal-overlay`, `#concept-map-overlay`, `#vault-manager-overlay`.
- Menús contextuales (texto, bullet, tabla, sidebar) construidos con `.menu-item`: iconos tokenizados, atajos a la derecha, peligro en rojo semántico.
- `[hidden]` con regla propia cuando el elemento tiene `display` distinto de none.
- Los diálogos se desmontan al cerrar: no guardar referencias obsoletas.

## §11 Ecuaciones

- `$…$` en línea: sin saltos, 1-500 chars, sin `$` dentro; `$$…$$` en bloque con delimitadores en líneas propias.
- `.math-inline`, `.math-display`: KaTeX con `trust:false`; `.math-display` envuelve `.katex-display`.
- Las fracciones en línea se insertan con `\displaystyle` si no lo traen (evita el encogimiento).
- Editor gráfico (`openEquationEditor`): modal `.equation-modal` con lienzo, paleta por categorías, buscador, campo LaTeX bidireccional, modo En línea/Bloque recordado y recientes. Accesible desde el menú de texto y el menú `/`.

## §12 Reglas transversales

1. Cambio mínimo: toca el selector implicado; tokens antes que números.
2. Evidencia: mide antes/después (px, ratio de contraste, scrollHeight).
3. No romper temas: claro y oscuro.
4. `[hidden]` necesita regla propia si el selector fija `display`.
5. Objetivos táctiles 28-44 px (Desktop) y foco visible.
6. Textos nuevos → `traducciones-ui` (es/en/zh).
7. Cambios de tarjetas/repaso → matriz `flashcard-image-layout.test.ts` (3 tipos × 2 superficies).

## §13 Cosas que no se tocan

- Vectores dorados y pesos FSRS: ver skill `fsrs7-audit`.
- Decisión de la tarjeta de repaso Mobile sin halo.
- Identidad del `cardFingerprint` y del formato del diario.
- Estilos de la cinta de esferas del Pomodoro y de la barra de progreso superior Mobile.
- `--ls-border` no existe: nunca usarlo.

## Registro de decisiones (histórico)

| Necesidad | Solución probada |
| --- | --- |
| Diálogo grande con contenido largo | `display:grid` con fila `minmax(0,1fr)` y `overflow:auto` solo en el cuerpo (ver editor de oclusión y editor de tarjeta). |
| Imagen con scroll interno | viewport con `overflow:auto` + `touch-action:pan-x pan-y`; el stage se ajusta al tamaño real de la imagen. En el editor de oclusión la imagen **nunca se agranda** (`occlusionFitScale()`), y solo con zoom se habilita el scroll interno para hacer pan. |
| Espaciado coherente de la sidebar | tokens `--ls-sidebar-*` en `:root` y `calc()` en las `@container`; la capa tema reutiliza el token. |
| Toolbars agrupadas | una sola fila con `overflow-x:auto`, separadores por contexto y botones de 28–44 px (ver `createTableToolbar`). |
| Desplegable que no trunca | `.search-results-dropdown` crece con el viewport (`max-height: min(70vh, 520px)`; en landscape ancho `width: clamp(320px, 30vw, 440px)` y superposición con sombra). El fragmento envuelve hasta 4 líneas con `--ls-search-snippet-max-height` y ofrece «Ver bloque completo»; **no** usar `white-space:nowrap` + ellipsis para texto de apoyo. |
| Sidebar: fijadas y estado vacío | Las fijadas se distinguen por negrita + icono de acento, **no** por el color del texto: `.sidebar-pinned .vault-tree-page-label` hereda el color de `.nav-item` (antes tenía `color:var(--ls-accent)` y `opacity:0.6`). Sin fijadas ni recientes, `.sidebar-empty-hint` da una pista en vez de dejar un hueco mudo. |
| Actividad anual | La vista activa es el **quipu** (`buildReviewHeatmapQuipuFromMonths` + `desktop.ts renderFlashcardHeatmap`): 12 hilos, un nudo rectangular por semana (15 × 9,6, `rx` 2) y cordel segmentado entre nudos. El helper `buildReviewHeatmapSnake` ya no existe; no lo propongas como alternativa sin volver a implementarlo. Referencias de la propuesta original: *Year in Pixels* y *serpentine/snake timeline*. |
| Panel de productividad | Dos tarjetas separadas (Pomodoro + Actividad) con helpers uniformes; humo de acento con opacidad ~0,05 y sombras por tema/subsección (`--focus-shadow-*`). El aro del Pomodoro usa bolitas grandes espaciadas conservando el degradado rojo/azul → verde. |
| Cabecera de Flashcards | El título «Flashcards» va **fuera y centrado**; las pestañas (`Repasar`/`Explorador`), el contador (`1 de 1`, sin «Tarjeta») y el mazo/deshacer/rehacer/sincronizar/Focus comparten una barra con `display:flex; justify-content:space-between`: el contador queda junto a las pestañas (`margin-left:0`) y el mazo empuja el resto a la derecha con `margin-left:auto`; `.flashcard-header-actions` y `.flashcard-toolbar` usan `display:contents` para que mazo e historial/Focus sean flex-items directos y se repartan entre líneas al estrecharse. El grid `1fr auto 1fr` anterior centraba el contador de forma falsa. La barra se **junta con el contenido** en una sola superficie: con la tarjeta en Repasar y con `.flashcard-explorer` en el explorador (`showFlashcardPanel()` marca `.flashcards-container.is-explorer`). Mismo fondo vía `--ls-card-bg`/`--ma-glass*`, sin borde entre ambas, radios solo arriba/abajo y divisoria a 18 px de cada fila. El padding vertical de la cabecera es 18 px arriba y abajo (antes 8 px arriba), igual que el de `.flashcard-box`. `.flashcard-progress[hidden]{display:none}` evita que el contador global aparezca en el explorador. Los botones usan superficies `--md-*` un escalón por encima, con `white-space:nowrap` para que no se partan en vertical, y la pestaña activa va rellena de acento. Se apila con `@container flashcards (max-width:700px)` sobre el **content-box** de `.flashcards-container` (no el viewport: con sidebar abierta colapsaba). El umbral anterior de 980 px se medía sobre ~912 px de contenido y apilaba en tres filas con espacio de sobra; 700 px mantiene una sola fila hasta que de verdad falta sitio, y a ≤420 px centra el progreso. |
| Metadatos de la tarjeta | Las herramientas (`.flashcard-card-tools`) y el badge FSRS comparten renglón en `.flashcard-card-header-meta` (`flex-wrap:wrap`, `gap:6px 10px`): si la caja se estrecha, solo el badge baja a una segunda fila. La nota contenedora (sin el prefijo «Origen:») y el contexto del padre viven en `.flashcard-card-context` (`justify-content:center`, `flex-wrap:wrap`) como un bloque centrado sobre la pregunta; ambos comparten `--ls-card-context-font-size`, color `--ls-text-muted` y familia heredada, con una flecha `#card-parent-arrow` que se oculta con el padre. El hueco hasta la pregunta debe ser moderado (~14 px): `margin-bottom:14px` en el bloque, `margin:0` en `.card-question` y `.flashcard-content` con `justify-content:flex-start`. 4 px pegaba el contexto a la pregunta; `safe center` + margin del 2 % dejaba ~44 px. |
| Fondos de secciones canvas | Usar los tokens `--ls-todo-bg` / `--ls-doing-bg` / `--ls-done-bg`, calibrados por modo, en lugar de mezclar el color de estado con un porcentaje fijo en el componente. Simple: 5 % claro / 4 % oscuro. El tablero Kanban no usa vidrio ni `backdrop-filter`. |
| Un solo scrollbar en Flashcards | La tarjeta crece con su contenido: `.flashcard-box { max-height:none }`, `.flashcard-content { overflow:visible }` (incluso en focus) y `.flashcard-image-scroller { overflow:visible }`; solo con zoom se habilita `overflow-y:auto` para hacer pan. En focus, `#view-flashcards { overflow:auto }` y el contenedor crece (`min-height:100%; height:auto`). Medido con imagen 1200×675: tarjeta 736,9 px y único scroller externo. Evitar scroll anidado en la tarjeta: con imágenes 16:9 se veía una barra dentro y otra en la vista. |
| Selección de oclusiones | Herramienta **Seleccionar** con marquee por arrastre **que puede empezar fuera de la imagen**, en el padding de `#image-occlusion-viewport` (el canvas cubre toda el área). `imagePoint()` acota a 0..1, así que el gesto entra en la imagen. **Clic** fija el ancla, **Shift+clic** selecciona el rango consecutivo y **Ctrl+clic** alterna una región suelta (convención de explorador); Ctrl+A selecciona todo y `G` agrupa. El rectángulo es `.image-occlusion-marquee` con borde de acento y relleno `color-mix` al 14 %. **El marquee fuera de la imagen funciona con cualquier herramienta activa** (no solo con Seleccionar): si el `pointerdown` cae en el padding de `#image-occlusion-viewport`, siempre se inicia selección; dentro de la imagen, la herramienta Dibujar sigue dibujando. La selección se refleja en `.image-occlusion-selection.selected` y en la lista lateral, y habilita **Agrupar selección**. |
| Paridad de editores de oclusión | El editor de **Mobile** es una readaptación responsive del de **Desktop**: mismas capacidades y tokens, toolbar y pie compactos (`--ls-control-height-sm` = 32 px, `--ls-font-size-control`) y `migrateSelect`/`syncCustomSelect` para el selector de modo. `occlusion-editor-contract.test.ts` falla si una capacidad existe solo en uno; ampliar el contrato antes de añadirla. |
| Editor de oclusión (escritorio) | El abierto desde Repasar es el **mismo** diálogo nativo que el de hacer clic en una imagen (`openImageOcclusionEditor`, sin `.is-review-occlusion`): solo cambia el refresco al guardar. La imagen se ajusta con `occlusionFitScale()` (nunca amplía) y el viewport reserva `padding:16px`; el stage mide exactamente la imagen pintada para que las máscaras porcentuales sigan coincidiendo. |
| Píldora del Pomodoro | `.pomodoro-clock` usa `width:min(var(--pomodoro-clock-width),100%)` (220 px) y `margin:14px auto 20px`. **Ya no hay `.pomodoro-clock::before` ni máscara SVG**: las 34 cuentas se generan en `#pomodoro-beads` con `src/views/pomodoro-beads.ts` (`.pomodoro-bead` en `style.css`) y se tiñen con virado escalonado, sin mezclar rojo y verde en sRGB. Los seis controles van en dos filas de 3 (acciones arriba, fases abajo) y en una sola fila con panel ancho; los de fase solo preparan el bloque. Las píldoras helper de `.focus-panel-heading` necesitan `border:1px` explícito: solo cambiar `border-color` no dibuja bordes laterales. Ver también la fila «Pomodoro — píldora y controles». |
| Escala de altura de botones | Tokens `--ls-control-height-sm/md/lg` (32/40/46 px) en `:root`, no números sueltos por conjunto. Medido en Flashcards antes: iconos de tarjeta 26 px, toolbar/select 28 px, pestañas 32 px, pie del editor 46 px. Después: 15 botones de la vista a 32 px (`sm`), acciones a 40 px (`md`) y diálogo a 46 px (`lg`); la sidebar compacta (34 px) y el selector de bóveda (44 px) son componentes propios y quedan fuera de la escala. |
| Tipografía de botones | Regla base `button { font: inherit; font-size: var(--ls-font-size-control) }` (token `calc(13px * var(--ls-font-scale, 1))`). Antes los `<button>` caían en Arial 13,33 px del UA; medidos 29 botones del editor después: todos con la familia del sistema y 15 px, salvo el botón compacto de la sidebar (11,7 px, componente propio). Ojo con el orden: un `font: inherit` posterior a `font-size` resetea el tamaño al del diálogo (18,46 px en Simple claro), que fue el «Cancelar gigante». Ver `references/CONTROLES.md`. |
| Paneles de productividad | En anchos intermedios sus cabeceras pueden colapsar: `.focus-panel-heading` lleva `flex-wrap:wrap` y `gap:6px`, el grupo de título `flex:1 1 auto; min-width:0`, el `h3` `overflow-wrap:anywhere` y las píldulas `flex:0 0 auto`. Así título y badge nunca se superponen. |
| Tarjetas del explorador | Tabla de una fila por tarjeta (`.flashcard-explorer-row`, 40 px) con celdas en rejilla; anchos de columna arrastrables/teclado persistidos en `sinnotas-flashcard-explorer-widths`, orden por clic en la cabecera (indicador ↑/↓) y menú contextual con iconos tokenizados. La selección múltiple (Ctrl/Cmd, Shift) cambia el menú a acciones de lote (suspender, reactivar, eliminar). Los chips de estado usan los tonos de la columna y las tarjetas de imagen muestran «Imagen». Detalle: `.flashcard-explorer-item` usa fuente 12 px × `--ls-font-scale`; pregunta/respuesta se limitan a 2 líneas con `-webkit-line-clamp` (omitido si hay imagen, `.has-image`); la parte revelada de una cloze usa `--ls-accent` para texto y fondo al 18 %, en el explorador y en `.card-answer` de Repasar; `.flashcard-explorer-locate` abre la nota, enfoca el bullet vía `cursorState` y hace `scrollIntoView`. |
| Hue del acento | Para evitar monotonía se derivan `--ls-accent-hue-1/2` con `oklch(from var(--ls-accent) l c calc(h ± N))` (N = 12); el giro se aplica a los tres helpers y a los botones de estilo, sin colores hexadecimales nuevos. |
| Panel «Acerca de» | Se quitó el párrafo de descripción de la app (solo Versión/Creador/Licencia). El `.sync-box` y los divisores entre `.settings-row` comparten `--ls-settings-card-border-color` (mismo color `srgb 0.6203 0.4977 0.1776`), con `padding-top: 10px` en las filas separadas; radio del contenedor `--ma-radius-xl` intacto. |
| Contenedor de subpestañas | `.settings-subtabs` usaba `1px solid var(--ls-border-subtle)` (casi invisible) mientras sus pestañas inactivas usaban `color-mix(in srgb, var(--ls-accent) 48%, var(--ls-border-color))`. Ahora ambos leen `--ls-settings-subtab-border-color`: mismo color medido (p. ej. `color(srgb 0.6203 0.4977 0.1776)`) y el radio del contenedor sigue siendo `--ma-radius-lg` (10 px) frente a `--ma-radius-md` (8 px) de las pestañas. |
| Tipografías en una fila (Ajustes) | `.font-selector-grid` pasó de 2 a 4 columnas (`repeat(4, minmax(0,1fr))`, con 2 columnas bajo 620 px) y las etiquetas perdieron el sufijo de familia: `Sans`, `Serif`, `Mono`, `Dyslexic` (es/en/zh actualizados en `i18n.ts`). Medido: 4 botones de 140,5 px en una sola fila dentro de 586 px, altura 34,4 px, sin desbordamiento. |
| Switch de tema en Ajustes | `#btn-theme-switch` pasó de botón de texto a `role="switch"` con sol y luna, pulgar que se desplaza y `aria-checked` (lo escribe `setTheme()`, nunca `innerText`: borraría los SVG). Radio y borde tokenizados: `--ls-theme-switch-radius` (`--ma-radius-md`, 8 px, antes 14 px), `--ls-theme-switch-border-width` (2 px) y `--ls-theme-switch-border-color` (acento al 70 %; hover/foco `--ls-accent`): antes era un botón `font-option-btn` con borde amarillo por el hue de `nth-child`. El `aria-label`/`title` «Modo Oscuro / Claro» ya tenía es/en/zh. Verificado en claro y oscuro. |
| Paleta de acento en Ajustes | `.accent-option` ya no es círculo perfecto (`50%`): usa `--ls-accent-option-radius` = `--ma-radius-md` (8 px) en el borde y en el disco interior `::after`, y `--ls-accent-option-inset` (0 px, antes 3 px → 2 px → 0 px) para que el color llene todo el borde. El activo se agranda con `--ls-accent-option-active-scale` (1,18 → 26 px pasan a 30,7 px) mediante `transform: scale()`, sin cambiar el layout; la regla `.accent-option.active:hover` conserva el `translateY(-1px)` del hover. Medido igual en claro y oscuro. |
| Átomo de progreso | **Eliminado en FASE 5.** Panel de productividad = Pomodoro + Actividad; no `focus-tree`/`.atom-*`/`.mol-*`. |
| Ajustes iterativos de un SVG | Encadena medidas concretas del DOM (`getAttribute`, `getComputedStyle`) con una captura por iteración: en el quipu se pasó de círculo a `<rect>`, se ajustaron radio/trazo, ancho y separación de hilos antes de darlo por bueno. El usuario puede pedir varios retoques sobre la misma figura; no des por cerrada una fase visual sin captura. |
| Grafo con pocos nodos | No confíes en que la física centra el grupo: con 4 notas y `centerStrength = 0.006` los nodos quedaron en y≈542–697 de un canvas de 643 px y la simulación se detuvo. Mide el bbox de píxeles pintados y centra la **caja envolvente** (`centerNodesInCanvas`), no el offset: mover el offset deja que la física vuelva a desplazarlos. No recentrar si el usuario hizo zoom/pan (`userAdjustedView`). |
| Pomodoro — píldora y controles | La píldora de 34 cuentas usa `src/views/pomodoro-beads.ts` en Desktop y Mobile: reparto por longitud de arco en una cápsula 220×58 y **virado escalonado** (cada cuenta cambia de golpe, sin mezclar rojo y verde en sRGB, que daba marrón). Paletas: enfoque rojo→verde, progresivo azul→verde, descanso verde→rojo. Los seis controles van en dos filas de 3 (acciones arriba, fases abajo) y en una sola fila con panel ancho; los botones de fase **preparan** el bloque y Inicio/Pausa lo arranca. `Saltar` solo existe en modo regresivo. |
| Helpers del panel de productividad | `.focus-panel-heading` es flex con título a la izquierda y helper fijo arriba a la derecha; el helper lleva `flex:0 1 auto`, `max-width:58%`, `white-space:normal` y `overflow-wrap:anywhere` para que se parta en palabras **dentro de su píldula** antes que bajar de fila. Con contenedor estrecho (≤210 px) los títulos se sustituyen por siglas **Po / Ac / Pg** mediante container queries. |
| Splash por superficie | `SurfaceSplash` (`src/surface-splash.ts`): capa absoluta dentro de la superficie que aparece **solo si la carga supera 150 ms** y se mantiene 320 ms mínimo. Ajustes = engranaje giratorio; Flashcards = abanico de tres cartas flotante; ambos con barra indeterminada de acento. Es distinto del splash de arranque (`#app-splash`, logo «Sn» + barra, estilos solo en `index.html`). No bloquea interacción (`pointer-events:none`), reintroduce `[hidden]{display:none}` y respeta `prefers-reduced-motion`. |
| Paginadores | Los botones `.btn-pagination` usan chevrons SVG con `--ls-icon-size-md` (sm en Diarios) y el acento tokenizado, no los glifos `<`/`>` ni «← Anterior». La regla de acento vive en `style.css`. En Tareas/Diarios el paginador se oculta **por diseño** cuando `totalPages <= 1` (`kanbanPageFor()`, `KANBAN_TASKS_PER_PAGE = 50`; en Diarios `journalsPageSize`): con menos de 50 tareas no aparece, no es un bug de CSS. |
| Tarjetas del Kanban | `.kanban-card.has-due` ya **no** lleva `border-left` de acento: el vencimiento se comunica con el chip de fecha del pie y el tinte de fondo. En tema la tarjeta conserva su borde completo de 1 px (`style.css`), que no es un acento lateral. |
| Tabla «Todas las páginas» | Divisoras entre filas y columnas con `--ls-table-border` (derivado del acento, visible en claro y oscuro), **sin `border-radius`** en `td:first-child`/`td:last-child` (filas cuadradas). El arrastre de `col-resizer` es exacto: tras el primer ajuste, `enablePreciseAllPagesWidths()` congela los anchos y `table.style.width` crece horizontalmente en vez de redistribuir; mínimos reducidos (título 48, fecha 56, acciones 40, propiedades 48). La celda YAML sin valor se deja en blanco y `.all-pages-property-cell-input` se edita **sin caja** (borde/fondo/radio/foco invisibles). El buscador y los seis botones de la toolbar llevan `border-color: var(--ls-accent)` en reposo (medido `rgb(29, 78, 216)`). |
| Tabla en un bullet (editor y tarjetas) | El marcador se centra verticalmente: `desktop.ts` → `syncBlockTableAlignment()` marca `.block-row.has-table` (`align-items:center`) y `flashcards-manager.ts` → `formatChildAnswerList()` marca el `<li>` con `.flashcard-table-item` (básica, cloze y oclusión). El `::before` sintético va a `left:-1.2em` en Desktop y `left:-0.9em` en Mobile para alinearlo con el marcador nativo (medido: ambos puntos a ~71 px en Repaso). La tabla de tarjetas se alinea a la izquierda en **ambas** superficies: `margin-left:0` (en Mobile el `margin:auto` la centraba). Matriz obligatoria ampliada con `TABLE_TEXT` y `tableCardsForVariant()` en `flashcard-test-matrix.ts`. |
| Bloques `{{query ...}}` | `.query-result-container` usa `width:fit-content`, `max-width:100%` y `border:1px solid var(--ls-accent)` en Desktop y en el editor de nota Mobile (medido 149 px frente a 750 px del contenedor). |
| Vista gráfica | El panel de vista previa de nodo muestra solo **Abrir nota**, centrado en el pie; sin selector de color ni ruta de nota; se quitó el helper inferior «Haz clic en un nodo…». `graph-preview-footer justify-content:center`. |
| Iconos tokenizados | `--ls-icon-size-sm/md/lg` y `--ls-control-height-sm/md/lg`, color en reposo `color-mix(in srgb, var(--ls-accent) 55%, …)` y acento pleno en hover/foco/activo. Ver `references/CONTROLES.md`. |
| Imagen en bullet (editor) | La fila con imagen es `display:block`; `imageLine` centra el bullet con la imagen (`align-items:center`); el texto va en `.block-image-preview-text` con `margin-left:42px` (ancho del tirador). No se comprime la imagen para que el texto quepa: el texto baja. El clic en el tirador revela el Markdown del bloque (apps similares); el clic en la imagen abre oclusiones. Ojo: al meter la imagen dentro de `.block-image-line` dejó de ser hija directa de `.block-row`, así que los selectores son `.block-row .block-image-node` (no `>`), o se pierden `border-radius` y el borde de acento en hover. |
| Tabla dentro de una tarjeta | `.card-question .markdown-table` y `.card-answer .markdown-table` llevan `margin-left:0; margin-right:0`: el `margin:auto` la centraba y parecía alejada del bullet. En el editor la tabla usa `width:max-content` y la sangría del outliner; no es un bug de la tabla. |
| Salto de scroll al indentar con imágenes | `renderBlocksTree()` guarda `scrollTop`, limpia el árbol y lo restaura; con imágenes el foco/caret y la carga cambian el layout justo después. Reservar `width/height` de las imágenes ya presentes y volver a restaurar en los dos frames siguientes y a los 250 ms (con token que evita restores obsoletos). Los tests de scroll deben usar `focus({preventScroll:true})` o el propio test induce el salto. |

---

## Actualizaciones (2026-12-12)

Consolidado de los cambios posteriores al primer mapa.

### Todas las páginas
- Toolbar **plana**: botones y buscador sin caja (borde 0, fondo transparente, iconos en acento, placeholder tokenizado); el anillo de foco no se dibuja.
- **Columna de selección** fija al inicio (checkbox por fila + marcar todo) y acción por lotes «Añadir propiedad (N)».
- Columnas de sistema nuevas: **Etiquetas**, **Enlaces entrantes** y **Enlaces salientes** (chips en una línea con desplegable si no caben; índice inverso una vez por render).
- Al crear una propiedad se elige su **tipo**: Texto o Checklist (sí/no).
- **Vistas guardadas**: el filtro es un árbol booleano con grupos AND/OR anidados (hasta 4 niveles/100 nodos); selector de vista en la toolbar.
- Anchos **fit-content por defecto** (sin anchos guardados hasta que el usuario ajusta) y **doble clic en el asa** recalcula el ancho al contenido.
- Acciones de fila con **iconos SVG tokenizados** (exportar y borrar), sin emoji.
- «Nueva nota» pide el nombre en un diálogo propio y conserva las propiedades del filtro activo.
- Contador con plural correcto (`1 página`, `0 páginas`).
- Divisoras de la tabla al 50 % de opacidad del token.

### Propiedades de la nota
- Editor gráfico por filas: clave, valor, borrar y «+ Añadir propiedad»; el tipo se infiere del valor (casilla solo para booleanos) y no hay botón que lo convierta a la fuerza.
- El panel está siempre presente; guarda al salir del campo o con Ctrl/Cmd+Enter.
- `pinned`/`pinned-at` se escriben como YAML estándar (`:`) y quedan fuera del editor.

### Bloques `{{query}}`
- Cabecera legible (resumen humano de la sintaxis + contador), resultados como filas con icono, guía gráfica cuando no hay término y resultados incrementales con «Mostrar más».
- Filtro `prop:clave=valor` (también `prop:clave`) además de `tag:` y `link:`.
- Autocompletado al escribir dentro de la consulta, con buscador propio, máximo 8 sugerencias y coincidencias por prefijo.

### Ecuaciones
- Editor modal (`openEquationEditor`): paleta por categorías, lienzo KaTeX con huecos, campo LaTeX bidireccional (parsea al modelo), modo En línea/Bloque recordado y recientes.
- Fracciones en línea se insertan con `\displaystyle` si no lo traen.
- `$…$` en línea sin saltos ni `$` internos; `$$…$$` en líneas propias.

### Ajustes
- «Recalcular propiedades» vive justo debajo de los ajustes FSRS del mazo.
- Límites diarios (nuevas/repasos) y umbral de sanguijuela junto a FSRS.

### Flashcards
- Marca de sanguijuela en la cabecera de la tarjeta y en el explorador; la tarjeta sigue en la cola.
- Botones de deshacer/rehacer del editor de ecuaciones con iconos tokenizados.

## Actualizaciones 2026-12-13

### Ajustes › Repaso
- **Carruseles de Tema y Color de acento**: una sola opción visible con flechas laterales, `fit-content` y centrados; en horizontal ambos comparten fila (2 columnas); radio 16 px del contenedor y 12 px de la opción; sin banda exterior.
- **Filtro global de notas**: buscador de 32 px tokenizado, lista paginada (20) con checkbox de **tres estados** (sin marcar → blanca → negra → sin marcar), filas con hover y paginación con chevrons SVG + `.pagination-info`.
- **Simulación de carga** junto a la retención: botón «Simular» y resultado en `.settings-help`.
- Botones de acciones y mantenimiento con el mismo relleno de acento de los recuadros de páginas (25 % en claro; teñido en oscuro); los primarios de hoja en un punto medio.

### Omnibar de búsqueda
- Tres grupos con cabecera propia y contador en píldora: **Notas**, **Etiquetas**, **En el contenido**. La cabecera es pegajosa y usa la misma superficie del desplegable (`--ma-glass`) para no parecer una banda al hacer scroll.
- Filas con icono SVG de 16 px: nota/diario, contenido y etiqueta. La carpeta va a la derecha en las notas (desambigua títulos repetidos); las etiquetas muestran `#tag` en chip y «N notas»; el contenido muestra el título de la página con su conteo de coincidencias.
- El chip de etiqueta se rellena de acento al pasar el ratón o seleccionar. «Crear nota» usa icono `+` y textos traducidos.
- **Panel propio (2026-12-13)**: las pestañas Recientes/Fijadas/Buscar son botones de icono SVG (historial, chincheta, lupa) en una rejilla de 3, separadas 12 px de la topbar; Recientes usa el reloj con flecha para no coincidir con el Pomodoro. El buscador vive en `#sidebar-search-panel` y su desplegable deja de flotar (`position: static`, sin borde ni sombra propios) para hacer scroll dentro del panel como la lista de notas. Con la consulta vacía se muestra una pista punteada; las cabeceras de sección no llevan fondo (solo el separador entre grupos).

### Panel de referencias
- Un único botón de flecha en la barra superior abre/cierra el panel (antes eran dos: grafo y columnas).
- Ancho ajustable arrastrando el borde izquierdo (`--reference-pane-width`, persistido en `sinnotas-reference-pane-width`) o con flechas/Home/End cuando el asa tiene el foco.
- En ≤1100 px el panel se apila **arriba** de la nota (`order:-1`) y el contenedor usa `justify-content:flex-start`: el centrado vertical de la fila dejaba el panel por encima del área visible.
- Un bloque de la referencia se edita **en el propio panel** con doble clic o Enter: Markdown crudo mientras se edita, guardado por `vault.scheduleSavePage` y las mismas operaciones de árbol que la nota en foco (Enter divide, Tab anida, Backspace une). Los bloques vacíos se pintan con placeholder para poder escribir el bullet nuevo. Se eliminaron los botones de ver/truncar, el lápiz y el textarea por bloque. Las ranuras y el grafo van sin caja (solo separadores finos) y el canvas del grafo tiene fondo suave redondeado y mide el alto restante de la sección.
- Las ranuras crecen con su contenido (`flex:0 0 auto`, `overflow:visible`) y el scroll único vive en `.reference-slots`: antes cada ranura se truncaba a 200 px. El grafo se pliega/despliega con el chevron de su cabecera (nunca es irreversible).

### Estadísticas y menú del grafo
- Sin bordes externos ni internos: el contraste se hace por superficie. En Enfoque › Estadísticas, tarjetas en `--ls-bg-tertiary` y KPI en `--ls-bg-primary`; en el menú del grafo, panel en `--ls-bg-tertiary`, cajas interiores en `--ls-bg-primary` y cabecera sin divisoria.

### Calificaciones de repaso
- Mapeo semántico fijo: **Otra vez** rojo, **Difícil** ámbar, **Bien** verde y **Fácil** azul. Desktop oscuro: `#e06c75`, `#e5c07b`, `#98c379`, `#61afef`; claro: `#b42318`, `#8a5a00`, `#166534`, `#1d4ed8`. Mobile conserva el mismo mapeo con `--mobile-success` para Bien y `--mobile-info` para Fácil.

## Ajustes 2026-12-16

- **Todas las páginas**: los controles de la barra se alinean a la izquierda (con el título y la lista), el buscador y el selector «Vista» comparten relleno de acento, y los tres botones de acción (+ / columnas / filtro) van **sin fondo** en reposo (solo acento), con relleno al pasar el cursor.
- **Tipografía de la tabla**: todas las celdas y su contenido usan la misma familia, `font-style: normal` y el tamaño de celda (`calc(0.85rem * 1.05)`); el título de la sección conserva su tamaño. Los encabezados de propiedad van **sin mayúsculas**.
- **Acciones y «+»** quedan fijas a la derecha (`position: sticky`) cuando la tabla desborda, para que añadir columnas no las deforme.
- **Casillas**: una sola marca (se suprime el `::after` global en el Listado), centrada en su caja.
- **Sidebar izquierda**: ancho ajustable de **240 a 640 px**.
- **Botón «Ajustes» del grafo**: fondo de acento sólido con texto `--md-on-primary` en ambos temas.
- **Diarios**: controles alineados a la izquierda y calendario con superficie teñida de acento (sin borde) para separarse de la sección.
