# Estilos de la superficie Mobile

Referencia de la skill `diseno-visual`. Se consulta por sección: busca el nombre de
la sección o del selector y lee solo ese bloque. La superficie Mobile vive en
`src/mobile/review-app.ts` (DOM/estado) y `src/mobile/mobile.css` (estilos); no
carga `style.css` ni las hojas de tema, así que usa sus propios tokens y un
puente hacia `--md-*`/`--ls-*`.

Índice: §0 fundamentos · §1 shell y scroll · §2 sidebar · §3 topbar · §4 cápsula ·
§5 tarjeta de repaso · §6 secciones y hojas · §7 páginas y diarios · §8 tareas ·
§9 enfoque y estadísticas · §10 retención/ajustes/FSRS · §11 mazos · §12 acerca de ·
§13 diálogos · §14 reglas transversales · §15 decisiones y no tocar.

---

## §0 Fundamentos y tokens

| Qué | Dónde / valor |
| :--- | :--- |
| Tokens base | `mobile.css` `:root`: `--mobile-bg`, `--mobile-bg-elevated`, `--mobile-bg-soft`, `--mobile-border`, `--mobile-text`, `--mobile-title`, `--mobile-muted`, `--mobile-accent`, `--mobile-accent-strong`, `--mobile-danger/warning/success`, `--mobile-radius` (14 px), `--mobile-font`, `--mobile-font-scale` |
| Tema claro | `:root[data-theme="light"]` redefine la base; el oscuro es el predeterminado (sin atributo) |
| Paleta de acento | `:root[data-accent="blue|green|violet|amber|rose|cyan|teal|indigo|orange|fuchsia|gray"]` ajusta `--mobile-accent` y `--mobile-accent-strong` |
| Puente de roles | `:root` copia a `--md-*` y `--ls-*` (p. ej. `--ls-accent: var(--mobile-accent)`, `--ls-accent-subtle`, `--ls-accent-hue-1: oklch(from var(--mobile-accent) l c calc(h + 26))`, `--ls-control-height-sm: 32px`, `--ls-font-size-control: 13px`) |
| Tipografía | `--mobile-font` con variantes por `data-font` (sans/serif/mono/dyslexic/system); la escala base es `calc(14px * var(--mobile-font-scale))` ≈ 16,15 px |
| Safe area | `--mobile-safe-area-*` = `max(env(...), var(--sinnotas-safe-area-*))`; el parche nativo v2 las publica en Android |
| Tema de la app | El fondo de la superficie y el texto usan siempre los tokens; nunca hex sueltos en componentes nuevos |

## §1 Shell, scroll y fondo

| Elemento | Selector | Estilo / decisión |
| :--- | :--- | :--- |
| Shell | `.mobile-shell` | Rejilla sidebar + contenido; fondo `--mobile-canvas` |
| Contenido | `.mobile-content` | **Es el único scroll** de la vista (`overflow-y:auto`); así la topbar baja con el contenido en vez de quedar fija. Restablecer `scrollTop` al abrir/cerrar sección |
| Área principal | `.mobile-main` | `overflow: visible` (ya no recorta); flex column, `align-items:flex-start` |
| Lienzo | `.mobile-shell`, `.mobile-main` | `--mobile-canvas` (claro `rgb(214,220,229)` aprox., oscuro `rgb(7,11,17)` aprox.) |
| Trama | `body.mobile-review-body` | Única capa de puntos del acento al 22 %, celdas de 18 px, sobre el lienzo. **No repetirla en contenedores anidados** (fases distintas = costura visible) |

## §2 Sidebar (menú Inicio)

Filas de navegación planas, sin tarjetas ni sombras.

| Elemento | Selector | Estilo |
| :--- | :--- | :--- |
| Panel | `.mobile-sidebar` | Fijo a la izquierda; halo radial de acento arriba + degradado; sin línea de borde (sombra de elevación suave) |
| Velo | `.mobile-sidebar-scrim` | `backdrop-filter: blur(16px) saturate(1.2)` + oscurecido `color(srgb 0 0 0 / 0.35)` |
| Fila | `.mobile-sidebar-action` | 46-48 px de alto, radio 12, fondo transparente, sin sombra; rejilla `34px 1fr` (+ columna del switch en Learning) |
| Icono | `.mobile-sidebar-action > span:first-child` | Cuadro de 34 px, radio 10, fondo del tono de la sección al 20 %, icono del tono (`--sidebar-tone`, giro de 5° por posición calculado en `review-app.ts`) |
| Etiqueta | `strong` | 15 px, peso 500, color `--mobile-text` |
| Activo | `.mobile-sidebar-action--accent` | Fondo de acento al 13 %, barra interior de 2 px (`inset 2px 0 0`), etiqueta e icono en acento y peso 650 |
| Interruptor Learning | `.mobile-learning-toggle .mobile-switch` | Píldora 44×24, acento cuando está activo; la columna del switch nunca se pisa |
| Limpieza del pie | `.mobile-sidebar-cleanup` | Tarjeta discreta con borde y fondo translúcido |

## §3 Topbar compartida

| Elemento | Selector | Estilo |
| :--- | :--- | :--- |
| Cabecera | `.mobile-header` | Sin fondo propio, sin línea divisoria y con 2 px de hueco antes de la cápsula; logo (abre Inicio) a la izquierda |
| Píldora de sección | `.mobile-section-chip` | Nombre de la sección en el topbar; en Repaso se muestran mazo e historial |
| Botones de historial | `.mobile-history-button` | Iconos tokenizados, deshabilitados si no hay nada que deshacer/rehacer |

## §4 Cápsula de progreso (cintas)

| Elemento | Selector | Estilo |
| :--- | :--- | :--- |
| Cápsula | `.mobile-ribbons` | Una fila: contador primero y esferas después; `border-radius: 10px`, alto 30, borde de acento ~58 %, fondo de acento al 14 % sobre superficie |
| Contador | `[data-counter]` | Círculo/píldora al inicio: radio 8, fondo de acento al 22 %, borde al 55 %, texto de acento |
| Fila | `.mobile-ribbon-row` | `height: 18px` (las esferas grandes miden 16 y no deben recortarse); el número de esferas se calcula sobre el **ancho de la fila** con `ResizeObserver`, no sobre la cápsula |
| Esfera grande / pequeña | `.ribbon-bead` | Radio 8 / 4 px; vacías en `--mobile-muted` al 45 %; se tiñen por índice según el progreso |
| **No tocar** | `.pomodoro-bead*`, cinta de progreso | El usuario pidió expresamente no cambiar sus colores |

## §5 Tarjeta de repaso

| Elemento | Selector | Estilo |
| :--- | :--- | :--- |
| Superficie | `.mobile-card` | Borde 2 px de acento mezclado, radio `--mobile-radius`, fondo con degradado de acento + hue y trama solo exterior; **sin halo gris** (decisión del usuario) |
| Meta | `.mobile-card-meta` | Píldora de tipo y marca de sanguijuela a la izquierda; controles de tamaño a la derecha |
| Tipo | `.mobile-pill` | Mismas métricas que la marca de sanguijuela: alto 22, 11 px × escala, borde 1 px, radio 999; acento al 22 % de fondo y 45 % de borde |
| Sanguijuela | `.mobile-card-leech` | Igual pero en `--mobile-danger` (fondo 16 %, borde 55 %) |
| Tamaño | `.mobile-size-button` | 28×28, borde neutro, iconos de 16 px |
| Pregunta/Respuesta | `.mobile-question`, `.mobile-answer` | Superficie de la tarjeta; respuesta oculta hasta revelar |
| Calificaciones | `.mobile-rating.again/hard/good/easy` | Fondo tintado del color de cada nota (12-14 %), borde de 1,5 px al 70-75 % y etiqueta en el color pleno |
| Mostrar respuesta | `.mobile-reveal` | Botón primario de acento con degradado y texto `--md-on-primary` |

## §6 Secciones y hojas

| Elemento | Selector | Estilo |
| :--- | :--- | :--- |
| Superficie de sección | `.mobile-section-view-body` | Borde 2 px de acento mezclado, radio de tarjeta, fondo degradado de acento + hue, sin sombra |
| Hoja de sección | `.mobile-editor` | Mismo lenguaje que la superficie; el scroll lo lleva `.mobile-content` |
| Títulos | `h3`, `.mobile-editor-header h2` | 17 px × escala, peso 700, color de acento (sin bordes laterales) |
| Campos | `input`, `textarea`, `select`, `.custom-select` | Borde neutro/acento mezclado, fondo de acento al 10 %, relieve interior; foco con anillo de acento |
| Botones de acción | `.mobile-primary`, `.mobile-edit-button`, `.mobile-settings-button` | Relleno degradado de acento y texto `--md-on-primary` |
| Secundarios | `.mobile-secondary` | Superficie suave con borde tokenizado; texto normal |
| Campos/recuadros marcados | `[data-section-view-body]` tarjetas | Relleno sólido de acento con texto `--md-on-primary` (páginas, mazos, métricas, charts, inputs de Pomodoro y FSRS) |

## §7 Páginas y diarios

- Fila de acciones sin fondo propio; «Nueva nota» primario, «Páginas»/«Calendario» alternan con `aria-pressed` y fondo de acento cuando están activos.
- `.mobile-page-item`: recuadro con relleno de acento, título y meta en `--md-on-primary`, botón de borrar con icono SVG de papelera (no la «x»), 36 px de objetivo.
- Buscador `.mobile-section-search`: borde se acenta al enfocar.
- Calendario `.journal-calendar-*`: navegación con botones de icono, día actual y con diario marcados por tokens.
- Paginador `[data-pages-prev/next]`: se oculta con una sola página.
- El borrado usa el diálogo propio `.mobile-confirm-dialog` (nunca `window.confirm`).

## §8 Tareas

| Elemento | Selector | Estilo |
| :--- | :--- | :--- |
| Columnas | `.mobile-task-column[data-kanban-status]` | **Cada una con su color**: `todo` → `--mobile-danger`, `doing` → `--mobile-warning`, `done` → `--mobile-success`, en degradado 18 % → 8 % |
| Tarjetas | `.mobile-task-card` | Superficie neutra, borde `--mobile-border`, sin sombra |
| Badges | `.mobile-task-badge` | Fondo del color del estado al 20 % |
| Añadir/cambiar estado | `.mobile-task-add`, `.mobile-task-cycle` | Botones de icono de 36 px mínimo |
| Menú de alta | `.mobile-task-add-menu` | Campos y calendario propios (`.journal-calendar-*`), nunca el date picker del SO |

## §9 Enfoque y estadísticas

- Métricas `.mobile-stats-metric`: recuadro con relleno de acento, etiqueta y cifra en `--md-on-primary`; la cifra se lee en acento-strong fuera de la tarjeta llena.
- Gráficas `.mobile-stats-chart`: tarjeta de acento con `h3` y cifras en `--md-on-primary`; pista de barra en `--md-on-primary` al 42 % y relleno sólido en `--md-on-primary`.
- Navegación de año con botones de icono de 36 px.
- Pomodoro: cuentas y aro **no se tocan**; controles con borde neutro en reposo y acento al interactuar; campos de duración con el tratamiento de acento.

## §10 Retención, Ajustes y FSRS

- Selector de mazo, retención (slider), intervalo máximo, pasos, parámetros FSRS-7 (bloque avanzado), acción de recálculo y pie de botones.
- Inputs y `.custom-select` con relleno de acento y texto `--md-on-primary`; el menú desplegable mide lo mismo que la etiqueta de la interfaz (13 px de control).
- Slider: caja táctil de 36 px aunque el riel mida 16.
- Confirmaciones de mantenimiento (reiniciar/convertir/reprogramar) con el diálogo propio de la app.
- Ajustes: tema (claro/oscuro), acento, idioma, tamaño de texto; opciones con borde neutro y activo en acento.

## §11 Mazos

- `.mobile-deck-card`: recuadro con relleno de acento; activo con acento-strong y badge «ACTIVO» legible.
- Acciones «Editar»/«Eliminar» dentro de la tarjeta con borde/fondo derivados de `--md-on-primary`.
- «Cerrar»/«+ Nuevo mazo» en el pie: el primario con relleno de acento.

## §12 Acerca de

- `renderAboutSection()`: filas `.mobile-about-row` directas, separadas con `--ls-settings-card-border-color`, sin subcontenedor.

## §13 Diálogos

| Elemento | Selector | Estilo |
| :--- | :--- | :--- |
| Confirmación | `.mobile-confirm-scrim`, `.mobile-confirm-dialog` | Diálogo propio de la app (estilo sección), nunca del SO; cancelar secundario, aceptar primario (peligro si es destructivo) |
| Editor de tarjeta/nota | `.mobile-editor-scrim[data-editor]` | Cabecera y pie fijos, solo el cuerpo desplaza; campo por caja con foco de acento |

## §14 Reglas transversales

1. **Sin hover**: en táctil el hover se queda pegado; `mobile.css` no contiene ninguna regla `:hover` (los estados son `:active`, `.active`, `:focus-visible`).
2. **Acento con intención**: borde neutro en reposo; acento en activo/seleccionado/foco.
3. **Profundidad interior**: bisel dentro de los elementos (`--mobile-bevel`), no sombras de tarjeta en contenedores.
4. **`[hidden]`**: cada contenedor que se oculta por JS necesita `<selector>[hidden] { display:none }`; `.mobile-review [hidden]` usa `!important`.
5. **Objetivos táctiles**: mínimo 36 px en iconos y 40 px en controles (WCAG AA pide 24; las guías móviles 44/48).
6. **Temas**: comprobar claro (`data-theme="light"`) y oscuro (sin atributo).
7. **Sin hex nuevos**: tokens o `color-mix` sobre ellos.

## §15 Decisiones y cosas que no se tocan

- Esferas del Pomodoro y cinta de progreso: colores intactos por petición expresa.
- Tarjeta de repaso: sin halo gris (el usuario lo rechazó); sí borde de acento.
- La trama de puntos va en el fondo exterior, no en los contenedores.
- Un solo scroll conjunto con la topbar; no volver a fijar la topbar.
- Vista Mobile mínima Android 13 (API 33); ver skill `mobile` para SAF.

## Registro de decisiones (histórico)

| Necesidad | Solución probada |
| --- | --- |
| Diálogo grande con contenido largo | `display:grid` con fila `minmax(0,1fr)` y `overflow:auto` solo en el cuerpo (ver editor de oclusión y editor de tarjeta). |
| Imagen con scroll interno | viewport con `overflow:auto` + `touch-action:pan-x pan-y`; el stage se ajusta al tamaño real de la imagen. En el editor de oclusión la imagen **nunca se agranda** (`occlusionFitScale()`), y solo con zoom se habilita el scroll interno para hacer pan. |
| Ocultar controles en móvil | `body.mobile-full-editor <selector> { display:none }` con ID para ganar especificidad sobre `style.css`. |
| Espaciado coherente de la sidebar | tokens `--ls-sidebar-*` en `:root` y `calc()` en las `@container`; la capa tema reutiliza el token. |
| Toolbars agrupadas | una sola fila con `overflow-x:auto`, separadores por contexto y botones de 28–44 px (ver `createTableToolbar`). |
| Desplegable que no trunca | `.search-results-dropdown` crece con el viewport (`max-height: min(70vh, 520px)`; en landscape ancho `width: clamp(320px, 30vw, 440px)` y superposición con sombra). El fragmento envuelve hasta 4 líneas con `--ls-search-snippet-max-height` y ofrece «Ver bloque completo»; **no** usar `white-space:nowrap` + ellipsis para texto de apoyo. |
| Sidebar: fijadas y estado vacío | Las fijadas se distinguen por negrita + icono de acento, **no** por el color del texto: `.sidebar-pinned .vault-tree-page-label` hereda el color de `.nav-item` (antes tenía `color:var(--ls-accent)` y `opacity:0.6`). Sin fijadas ni recientes, `.sidebar-empty-hint` da una pista en vez de dejar un hueco mudo. |
| Panel de productividad | Dos tarjetas separadas (Pomodoro + Actividad) con helpers uniformes; humo de acento con opacidad ~0,05 y sombras por tema/subsección (`--focus-shadow-*`). El aro del Pomodoro usa bolitas grandes espaciadas conservando el degradado rojo/azul → verde. |
| Cabecera de Flashcards | El título «Flashcards» va **fuera y centrado**; las pestañas (`Repasar`/`Explorador`), el contador (`1 de 1`, sin «Tarjeta») y el mazo/deshacer/rehacer/sincronizar/Focus comparten una barra con `display:flex; justify-content:space-between`: el contador queda junto a las pestañas (`margin-left:0`) y el mazo empuja el resto a la derecha con `margin-left:auto`; `.flashcard-header-actions` y `.flashcard-toolbar` usan `display:contents` para que mazo e historial/Focus sean flex-items directos y se repartan entre líneas al estrecharse. El grid `1fr auto 1fr` anterior centraba el contador de forma falsa. La barra se **junta con el contenido** en una sola superficie: con la tarjeta en Repasar y con `.flashcard-explorer` en el explorador (`showFlashcardPanel()` marca `.flashcards-container.is-explorer`). Mismo fondo vía `--ls-card-bg`/`--ma-glass*`, sin borde entre ambas, radios solo arriba/abajo y divisoria a 18 px de cada fila. El padding vertical de la cabecera es 18 px arriba y abajo (antes 8 px arriba), igual que el de `.flashcard-box`. `.flashcard-progress[hidden]{display:none}` evita que el contador global aparezca en el explorador. Los botones usan superficies `--md-*` un escalón por encima, con `white-space:nowrap` para que no se partan en vertical, y la pestaña activa va rellena de acento. Se apila con `@container flashcards (max-width:700px)` sobre el **content-box** de `.flashcards-container` (no el viewport: con sidebar abierta colapsaba). El umbral anterior de 980 px se medía sobre ~912 px de contenido y apilaba en tres filas con espacio de sobra; 700 px mantiene una sola fila hasta que de verdad falta sitio, y a ≤420 px centra el progreso. |
| Metadatos de la tarjeta | Las herramientas (`.flashcard-card-tools`) y el badge FSRS comparten renglón en `.flashcard-card-header-meta` (`flex-wrap:wrap`, `gap:6px 10px`): si la caja se estrecha, solo el badge baja a una segunda fila. La nota contenedora (sin el prefijo «Origen:») y el contexto del padre viven en `.flashcard-card-context` (`justify-content:center`, `flex-wrap:wrap`) como un bloque centrado sobre la pregunta; ambos comparten `--ls-card-context-font-size`, color `--ls-text-muted` y familia heredada, con una flecha `#card-parent-arrow` que se oculta con el padre. El hueco hasta la pregunta debe ser moderado (~14 px): `margin-bottom:14px` en el bloque, `margin:0` en `.card-question` y `.flashcard-content` con `justify-content:flex-start`. 4 px pegaba el contexto a la pregunta; `safe center` + margin del 2 % dejaba ~44 px. |
| Contexto del bullet padre | En escritorio (`.flashcard-parent-context`) es texto plano: sin borde, fondo, radio ni padding, con la misma tipografía que la nota contenedora. En review/móvil (`.mobile-parent-context`) aplica el mismo criterio: texto plano, sin caja, con `font-size` y color de `.mobile-card-source`. `describeParentBlock()` devuelve Markdown renderizado y saneado (wikilinks, negritas, código), truncado a 10 palabras; la caja usa `width: fit-content` para no ocupar toda la tarjeta, con `overflow-wrap:anywhere` y `max-width:100%` para que el texto largo no rompa el layout. Los `.markdown-wikilink` siguen renderizándose pero heredan el color del texto dentro de `#view-flashcards` y del modo review (`.mobile-review`), sin subrayado de color. |
| Editor de tarjeta (escritorio = review) | `#card-editor-overlay` y `.mobile-editor-scrim[data-editor]` son el mismo patrón: cabecera y pie fijos, solo `.card-editor-body` / `.mobile-editor-scroll` desplaza (`overscroll-behavior:contain`). El carril lleva `scrollbar-gutter:stable` + `padding-right:20px` (como `.settings-tab-panel`) para que la barra no quede pegada a los campos. Cada campo es una caja distinguishable: superficie `--ls-bg-secondary` (`--mobile-bg-soft` en review), borde `1px` con `--ls-border-color`, radio 12 px, padding `12px 13px`, `min-height:86px` y foco con anillo de 3 px del acento (`box-shadow`, sin `outline`). Las filas de bullets usan las mismas cajas con `padding:8px 10px`, `min-height:44px` y botones de 32 px (`--ls-control-height-sm`). Pie con separador, `gap:9px` y botones de 46 px / `padding:10px 18px`. **Ojo:** `--ls-border` no existe en este repo: usarlo deja el borde en 0 px y los campos parecen texto suelto sobre el diálogo (medido: fondo del campo igual al del diálogo y borde `0px`). |
| Fondos de secciones canvas | Usar los tokens `--ls-todo-bg` / `--ls-doing-bg` / `--ls-done-bg`, calibrados por modo, en lugar de mezclar el color de estado con un porcentaje fijo en el componente. Simple: 5 % claro / 4 % oscuro. El tablero Kanban no usa vidrio ni `backdrop-filter`. |
| Un solo scrollbar en Flashcards | La tarjeta crece con su contenido: `.flashcard-box { max-height:none }`, `.flashcard-content { overflow:visible }` (incluso en focus) y `.flashcard-image-scroller { overflow:visible }`; solo con zoom se habilita `overflow-y:auto` para hacer pan. En focus, `#view-flashcards { overflow:auto }` y el contenedor crece (`min-height:100%; height:auto`). Medido con imagen 1200×675: tarjeta 736,9 px y único scroller externo. Evitar scroll anidado en la tarjeta: con imágenes 16:9 se veía una barra dentro y otra en la vista. |
| Selección de oclusiones | Herramienta **Seleccionar** con marquee por arrastre **que puede empezar fuera de la imagen**, en el padding de `#image-occlusion-viewport` (el canvas cubre toda el área). `imagePoint()` acota a 0..1, así que el gesto entra en la imagen. **Clic** fija el ancla, **Shift+clic** selecciona el rango consecutivo y **Ctrl+clic** alterna una región suelta (convención de explorador); Ctrl+A selecciona todo y `G` agrupa. El rectángulo es `.image-occlusion-marquee` con borde de acento y relleno `color-mix` al 14 %. **El marquee fuera de la imagen funciona con cualquier herramienta activa** (no solo con Seleccionar): si el `pointerdown` cae en el padding de `#image-occlusion-viewport`, siempre se inicia selección; dentro de la imagen, la herramienta Dibujar sigue dibujando. La selección se refleja en `.image-occlusion-selection.selected` y en la lista lateral, y habilita **Agrupar selección**. |
| Paridad de editores de oclusión | El editor de **Mobile** es una readaptación responsive del de **Desktop**: mismas capacidades y tokens, toolbar y pie compactos (`--ls-control-height-sm` = 32 px, `--ls-font-size-control`) y `migrateSelect`/`syncCustomSelect` para el selector de modo. `occlusion-editor-contract.test.ts` falla si una capacidad existe solo en uno; ampliar el contrato antes de añadirla. |
| Editor de oclusión (escritorio) | El abierto desde Repasar es el **mismo** diálogo nativo que el de hacer clic en una imagen (`openImageOcclusionEditor`, sin `.is-review-occlusion`): solo cambia el refresco al guardar. La imagen se ajusta con `occlusionFitScale()` (nunca amplía) y el viewport reserva `padding:16px`; el stage mide exactamente la imagen pintada para que las máscaras porcentuales sigan coincidiendo. |
| Escala de altura de botones | Tokens `--ls-control-height-sm/md/lg` (32/40/46 px) en `:root`, no números sueltos por conjunto. Medido en Flashcards antes: iconos de tarjeta 26 px, toolbar/select 28 px, pestañas 32 px, pie del editor 46 px. Después: 15 botones de la vista a 32 px (`sm`), acciones a 40 px (`md`) y diálogo a 46 px (`lg`); la sidebar compacta (34 px) y el selector de bóveda (44 px) son componentes propios y quedan fuera de la escala. |
| Tipografía de botones | Regla base `button { font: inherit; font-size: var(--ls-font-size-control) }` (token `calc(13px * var(--ls-font-scale, 1))`). Antes los `<button>` caían en Arial 13,33 px del UA; medidos 29 botones del editor después: todos con la familia del sistema y 15 px, salvo el botón compacto de la sidebar (11,7 px, componente propio). Ojo con el orden: un `font: inherit` posterior a `font-size` resetea el tamaño al del diálogo (18,46 px en Simple claro), que fue el «Cancelar gigante». Ver `references/CONTROLES.md`. |
| Paneles de productividad | En anchos intermedios sus cabeceras pueden colapsar: `.focus-panel-heading` lleva `flex-wrap:wrap` y `gap:6px`, el grupo de título `flex:1 1 auto; min-width:0`, el `h3` `overflow-wrap:anywhere` y las píldulas `flex:0 0 auto`. Así título y badge nunca se superponen. |
| Tarjetas del explorador | `.flashcard-explorer-item` usa fuente 12 px × `--ls-font-scale`; pregunta/respuesta se limitan a 2 líneas con `-webkit-line-clamp` (omitido si hay imagen, `.has-image`). La parte revelada de una cloze usa `--ls-accent` para texto y fondo con `color-mix` al 18 %, tanto en el explorador como en `.card-answer` de Repasar. El botón `.flashcard-explorer-locate` (`Ir al bloque en la nota`) abre la nota, enfoca el bullet vía `cursorState` y hace `scrollIntoView`. |
| Sidebar de Ajustes | Navegación vertical tipo *navigation rail* / *ActionList*: una sola superficie con borde completo, pestañas sin borde, activo con `--ls-accent-subtle` + texto `--ls-accent` y peso 650, sin puntos de colores ni `box-shadow: inset` (borde de un solo lado); `:focus-visible` con `outline`. Misma jerarquía en ambos modos. El padding vertical de `#settings-overlay .settings-tab` viene de `--ls-settings-tab-padding-y` (10 px, antes 6 px → botones de ~33 px): da botones de ~41 px sin tocar `min-height` ni el gap de 4 px. Referencias: M3 Navigation Rail (indicador envuelve la etiqueta) y shadcn/ui `SidebarMenuButton` (`isActive` → fondo `--sidebar-accent`). |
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
| Cintas de progreso (Mobile) | Bajo el topbar, **una sola fila centrada al 50 % del ancho** de esferas alternadas: grande (radio 8 px) del Pomodoro, pequeña (radio 4 px) del contador, con separación y padding lateral. El número de esferas se calcula según el ancho disponible (`ResizeObserver`) y se tiñen **por índice** de izquierda a derecha, como la píldora de 34 cuentas. Las del contador usan `--ls-accent-hue-1` (giro de 26° del acento); las del Pomodoro respetan la fase (enfoque rojo→verde, progresivo azul→verde, descanso verde→rojo). |
| Botones compactos de pie (Mobile) | Los botones del pie de FSRS y de «Borrar tareas completadas» (Completadas) comparten el mismo patrón: `min-height: var(--ls-control-height-sm)` (32 px), `padding: 6px 12px`, `border-radius: var(--ls-radius-sm)` (10 px), `font-size: var(--ls-font-size-control)` (13 px) y borde tokenizado (`--md-outline-variant`). Sin `box-shadow` en el botón principal; los estados vacíos no dejan hueco entre «Aplicar recálculo» y el pie. |
| Alta de tareas (Mobile) | El botón «+» va en la cabecera de la columna, junto a la flecha de cambio de estado, con el mismo tamaño (28 px), borde tokenizado y radio 8 px. Abre un menú con campo de texto y calendario propio `.mobile-task-date-trigger` + `.mobile-task-calendar` (`.journal-calendar-*`, no `input[type="date"]` ni calendario del SO; tokenizado, `.mobile-task-add-menu` + `.mobile-task-menu-item` + `input` + `.mobile-task-date-trigger` `border-color:var(--ls-accent)`, menú `border-radius:var(--mobile-radius)`, subsecciones `border-radius:var(--ls-radius-sm,10px)`, fuente `--ls-font-size-control`, `is-selected`, ampliado `width:70%; max-width:360px; margin:8px auto 0` (70% del menú, con tope en pantallas anchas); `openNewTaskForm` usa `selectedDate` → `task-due::`. La tarea se crea en el diario de la fecha elegida **con el prefijo del estado visible** (TODO/DOING/DONE), no siempre TODO. El menú contextual de la tarjeta ya no incluye «Añadir tarea hoy». |
| Splash por superficie | `SurfaceSplash` (`src/surface-splash.ts`): capa absoluta dentro de la superficie que aparece **solo si la carga supera 150 ms** y se mantiene 320 ms mínimo. Ajustes = engranaje giratorio; Flashcards = abanico de tres cartas flotante; ambos con barra indeterminada de acento. Es distinto del splash de arranque (`#app-splash`, logo «Sn» + barra, estilos solo en `index.html`). No bloquea interacción (`pointer-events:none`), reintroduce `[hidden]{display:none}` y respeta `prefers-reduced-motion`. |
| Estilo unificado de secciones (Mobile) | La superficie de sección (`.mobile-section-view-body`, `.mobile-card`) conserva su identidad: borde de acento mezclado y fondo elevado. Dentro de ella, **todos** los controles siguen una sola jerarquía: borde neutro `--mobile-border` en reposo y `--mobile-accent` solo en activo/seleccionado/foco (tema, acento, idioma, acciones de Ajustes, mazos, páginas, tareas, enfoque, retención, estadísticas). Fondos por rol: contenedores `--mobile-bg-elevated`, controles `--mobile-bg-soft`, activo `color-mix(accent 16%, elevated)`. El borde derecho de `.mobile-sidebar` es un degradado horizontal suave hacia el acento (sin línea dura). Reglas al final de `mobile.css`; sin elementos nuevos, solo color/fondo/grosor. Profundidad global: `--mobile-bevel` (brillo interior arriba + sombra interior abajo) y `--mobile-elev-1/2/3` aplicados por rol a superficies, tarjetas, botones, campos y etiquetas; excluidas las esferas del Pomodoro y la cinta de progreso. |
| Menú Inicio (Mobile) | Orden de `.mobile-sidebar-sections`: Repaso, Ajustes, Pomodoro, Mazos, Aprendizaje, Páginas y diarios, Tareas, Enfoque y repasos, Retención, Acerca de. `Aprendizaje` es `.mobile-learning-toggle[data-action="toggle-learning"]`, no `data-section`. **Lista de navegación plana** (patrón aprobado): filas de 50 px (`.mobile-sidebar-action` `min-height:48px`, padding `7px 10px`, radio 12 px, borde y fondo transparentes, `gap:4px` en la rejilla) para que las 10 entradas quepan sin scroll en 670 px de alto (antes: tarjetas de 64 px con borde de acento = 748 px y scroll). El tono por sección (giro de **5° por posición**, `hexToHsl` en `review-app.ts` → `--sidebar-tone`, porque `oklch(from …)` dentro de `color-mix` falla en WebView) vive **solo en el icono** de 34 px (fondo al 12 %), no en el borde; el acento pleno se reserva para `.mobile-sidebar-action--accent` (Ajustes: fondo al 10 %, texto e icono en `--mobile-accent`). Etiqueta `strong` 14 px/600. Sin `filter: brightness()`: la superficie la dan los tokens (`--mobile-bg-elevated`/`--mobile-bg`). Hover/foco con state layer M3 (`box-shadow: inset 0 0 0 100vmax color-mix(currentColor 8–10%)`). |
| Topbar compartido (Mobile) | El `<header class="mobile-header">` es común a todas las secciones: a la izquierda «Sin Notas / Vault local» (el logo abre **Inicio**, el único cambio de sección); en Repaso, a la derecha el selector de mazo y deshacer/rehacer; en el resto, una **píldula con el nombre de la sección** (`.mobile-section-chip`) y esos controles ocultos con `[hidden]`. No hay botón «Volver» ni breadcrumb «Mobile / …»: el nombre vive solo en la píldula. Al abrir una sección, ocultar también las acciones de repaso; al volver a Repaso, restaurarlas. |
| Tarjeta de repaso (Mobile) | `.mobile-card` lleva **borde notorio** (`2px` con acento mezclado) y la profundidad global del sistema `--mobile-bevel` + `--mobile-elev-*` (bisel interior y elevación); el halo antiguo `var(--mobile-shadow)` sigue descartado. La superficie alrededor queda transparente. Verificado con `getComputedStyle(...).boxShadow`. |
| Tabla «Todas las páginas» | Divisoras entre filas y columnas con `--ls-table-border` (derivado del acento, visible en claro y oscuro), **sin `border-radius`** en `td:first-child`/`td:last-child` (filas cuadradas). El arrastre de `col-resizer` es exacto: tras el primer ajuste, `enablePreciseAllPagesWidths()` congela los anchos y `table.style.width` crece horizontalmente en vez de redistribuir; mínimos reducidos (título 48, fecha 56, acciones 40, propiedades 48). La celda YAML sin valor se deja en blanco y `.all-pages-property-cell-input` se edita **sin caja** (borde/fondo/radio/foco invisibles). El buscador y los seis botones de la toolbar llevan `border-color: var(--ls-accent)` en reposo (medido `rgb(29, 78, 216)`). |
| Tabla en un bullet (editor y tarjetas) | El marcador se centra verticalmente: `desktop.ts` → `syncBlockTableAlignment()` marca `.block-row.has-table` (`align-items:center`) y `flashcards-manager.ts` → `formatChildAnswerList()` marca el `<li>` con `.flashcard-table-item` (básica, cloze y oclusión). El `::before` sintético va a `left:-1.2em` en Desktop y `left:-0.9em` en Mobile para alinearlo con el marcador nativo (medido: ambos puntos a ~71 px en Repaso). La tabla de tarjetas se alinea a la izquierda en **ambas** superficies: `margin-left:0` (en Mobile el `margin:auto` la centraba). Matriz obligatoria ampliada con `TABLE_TEXT` y `tableCardsForVariant()` en `flashcard-test-matrix.ts`. |
| Bloques `{{query ...}}` | `.query-result-container` usa `width:fit-content`, `max-width:100%` y `border:1px solid var(--ls-accent)` en Desktop y en el editor de nota Mobile (medido 149 px frente a 750 px del contenedor). |
| Vista gráfica | El panel de vista previa de nodo muestra solo **Abrir nota**, centrado en el pie; sin selector de color ni ruta de nota; se quitó el helper inferior «Haz clic en un nodo…». `graph-preview-footer justify-content:center`. |
| Iconos tokenizados | `--ls-icon-size-sm/md/lg` y `--ls-control-height-sm/md/lg`, color en reposo `color-mix(in srgb, var(--ls-accent) 55%, …)` y acento pleno en hover/foco/activo. Ver `references/CONTROLES.md`. |
| Imagen en bullet (editor) | La fila con imagen es `display:block`; `imageLine` centra el bullet con la imagen (`align-items:center`); el texto va en `.block-image-preview-text` con `margin-left:42px` (ancho del tirador). No se comprime la imagen para que el texto quepa: el texto baja. El clic en el tirador revela el Markdown del bloque (apps similares); el clic en la imagen abre oclusiones. Ojo: al meter la imagen dentro de `.block-image-line` dejó de ser hija directa de `.block-row`, así que los selectores son `.block-row .block-image-node` (no `>`), o se pierden `border-radius` y el borde de acento en hover. |
| Imagen en flashcard (3 tipos) | `formatChildAnswerList()` emite `<img class="flashcard-child-image" data-image-source="…">`; CSS `display:block` + `max-width:100%` + `max-height:min(52vh,520px)` hace que el texto baje y nada desborde. Aplica a los 3 tipos de la matriz (`basic #card`, `cloze ==…==`, `oclusión`). Mismo comportamiento en `mobile.css` bajo `.mobile-question/.mobile-answer`. |
| Tabla dentro de una tarjeta | `.card-question .markdown-table` y `.card-answer .markdown-table` llevan `margin-left:0; margin-right:0`: el `margin:auto` la centraba y parecía alejada del bullet. En el editor la tabla usa `width:max-content` y la sangría del outliner; no es un bug de la tabla. |
| Salto de scroll al indentar con imágenes | `renderBlocksTree()` guarda `scrollTop`, limpia el árbol y lo restaura; con imágenes el foco/caret y la carga cambian el layout justo después. Reservar `width/height` de las imágenes ya presentes y volver a restaurar en los dos frames siguientes y a los 250 ms (con token que evita restores obsoletos). Los tests de scroll deben usar `focus({preventScroll:true})` o el propio test induce el salto. |
| Editor de nota Mobile (F6.2) | Ocupa más pantalla (fullscreen), no ventana pequeña. Bullets y contenedores sin truncar (`overflow:visible`, `word-break:break-word`), `<textarea>` con auto-grow en lugar de scroll interno y `.block-children` con sangría. Calendario de diarios portado de Desktop con `.journal-calendar-*`. Ojo: `.block-image-preview-text` solo tiene regla en `style.css`; en Mobile hay que añadirla a `mobile.css` si se quiere el mismo centrado. |
| «Páginas y diarios» Mobile (M1–M7) | `.mobile-pages-actions` (M1): `justify-content:center`, `flex-wrap:wrap`, «Nueva nota» + «Páginas» + «Calendario» `flex:0 0 auto`, `min-height:var(--ls-control-height-sm,32px)`, `padding:6px 14px`, `font-size:var(--ls-font-size-control,13px)`. `.mobile-page-item` (M2) y `.mobile-section-search` (M3) `border-color:var(--ls-accent)`; `.mobile-page-item` `position:relative`, `.mobile-page-open` abre nota y `.mobile-page-delete` `x` sin borde `position:absolute; top:8px; right:8px`, borra con `confirmDeleteNote` diálogo propio `.mobile-confirm-scrim`/`.mobile-confirm-dialog` estilo app (no SO ni `window.confirm`/plugin `dialog`) → `vault.deletePage`; `.mobile-page-delete z-index:1`. «Páginas» y «Calendario» (M4) son dos botones independientes `aria-pressed`, no toggle; con calendario abierto se oculta `.mobile-pages-container` (`hidden` + `[hidden]{display:none}`); «Páginas» restaura lista; al pulsar un día se abre el editor Mobile para ese diario (M5). `.journal-calendar` (M6) `border-color:var(--ls-accent)`; `.journal-calendar-navigation .btn-icon` (M7) `box-shadow:none`, `background-color:transparent`, `border:1px solid var(--ls-accent)`, `color:var(--ls-accent)`. |
| Acerca de Mobile (M11–M13) | `renderAboutSection()` (`src/mobile/review-app.ts`): sin párrafo de descripción de la app (M11); sin subcontenedor `.mobile-about-card`: las filas `.mobile-about-row` van directas en el contenedor «Acerca de» (`.mobile-section-view-body`) (M12); separadores `.mobile-about-row + .mobile-about-row { margin-top:8px; border-top:1px solid var(--ls-settings-card-border-color); padding-top:10px }` (M13). Mobile define `--ls-settings-card-border-color` en su puente `:root`; réplica móvil del panel Acerca de de Ajustes Desktop. |

---

## Actualizaciones (2026-12-12)

Consolidado de los cambios posteriores al primer mapa. Busca aquí el tema concreto.

### Hover y estados
- **Cero reglas `:hover` en `mobile.css`** (se eliminaron todas). En táctil el hover queda pegado. Usar `:active`, `.active`/`.is-active` y `:focus-visible`.

### Trama y superficies
- La trama de puntos se pinta **una sola capa** en el fondo exterior (`body.mobile-review-body`): repetirla en contenedores anidados con orígenes distintos producía una costura visible.
- Superficie de sección/tarjeta/hoja: **borde 2 px de acento mezclado + degradado de acento con hue**, sin sombra.
- **Oscuro**: los interiores (campos, tarjetas, listas) son más oscuros que el contenedor; el relleno de acento se mezcla con el fondo y el texto usa `--md-on-primary`. El contenedor de sección mantiene su brillo (no se oscurece).

### Sidebar
- Cabecera de marca: cuadro «Sn» en degradado de acento + «Sin Notas» centrado (18 px × escala).
- Filas planas de 46-48 px, iconos con el tono de su sección (más luminosos en oscuro), activo con fondo **opaco** de acento y **sin barra lateral**.
- Velo: `blur(16px) saturate(1.2)` + negro al 35 %.

### Cápsula de esferas
- Una sola línea: contador al inicio en su círculo y serie de esferas después; radio 10 px (cápsula) y 8 px (contador).
- Relleno de acento con texto `--md-on-primary`; esferas vacías al 30 % y llenas al 100 % de on-primary.
- El número de esferas se calcula con el ancho de **la fila** (`ResizeObserver` sobre la fila + pasada tras layout); la fila mide 18 px para no recortar las grandes.
- **Las esferas del Pomodoro conservan sus colores.**

### Calificaciones
- Colores semánticos fijos: Otra vez rojo, Difícil ámbar, Bien verde y **Fácil azul** (`--mobile-info: #3b82f6`, nunca derivado del acento).
- Claro: tintes saturados (34-36 %) y texto oscurecido (contraste 6,4-8,8:1). Oscuro: tintes suaves.

### Controles
- Interruptor: píldora 46×26; apagado hueco con borde de acento y bola tenue; encendido relleno de acento con bola de contraste. Alineado en la fila 1 de la rejilla (nunca `span 2`).
- Sliders: apariencia nativa + `accent-color` (el estilo propio dejaba una capa residual).
- Paginación e historial: relleno de acento con icono blanco; deshabilitados **sin opacidad global** (fondo de acento atenuado).
- Botones de acción de las hojas: relleno de acento con texto on-primary.

### Ajustes
- Carruseles de tema y acento: **una sola opción visible** y flechas que recorren el resto; ancho de contenido (`fit-content`) y centrado; en horizontal, tema y acento en la misma fila (2 columnas); radios 16/12; sin banda de fondo exterior.
- Acciones de Bóveda y mantenimiento: botones de ancho de contenido y centrados; en horizontal, mosaico `auto-fit`.
- Títulos de subsección sin mayúsculas forzadas.

### Calendario (Páginas y diarios)
- Superficie de acento con textos on-primary; botones de mes sin borde.

### Listas y propiedades
- Columna de etiquetas/enlaces: una sola línea, chips sin «#», desplegable si no caben.
- Panel de propiedades: filas `clave · valor · papelera` en fit-content, **tipo inferido** (sin botón que lo cambie), sugerencias de valor por propiedad, contenedor con borde fuerte y sin fondo, campos al 50 %.

### Layout y pie
- **Un solo scroll**: `.mobile-content` desplaza la vista entera; la topbar baja con el contenido (`2px` de hueco con la cápsula) y no lleva línea divisoria.
- `.mobile-main` con `flex: 1 0 auto`: su caja crece con la tarjeta para que el pie (herramientas y calificaciones) quede **después** de la tarjeta, no flotando.
- Ritmo vertical de 8 px entre topbar, cápsula, tarjeta y acciones.
- Editor de tarjeta: los `textarea` crecen con el contenido (sin scroll interno).

### Tareas
- Cada columna conserva su color por estado (rojo/ámbar/verde).
- Las tarjetas ocupan todo el subcontenedor en una sola columna (se anularon los mosaicos de 2/3 columnas en pantallas anchas), respetando el padding de la columna.

### Diálogos
- Confirmaciones con el diálogo propio de la app (`.mobile-confirm-dialog`), nunca `window.confirm`.

## Actualizaciones (2026-12-13)

- **Interruptor de Aprendizaje**: píldora 46×26; apagado hueco con borde de acento y bola tenue a la izquierda, encendido relleno de acento con bola `--md-on-primary` a la derecha. Alineado en la fila 1 de la rejilla.
- **Calificaciones**: Fácil siempre azul (`--mobile-info`), nunca derivado del acento; tintes semánticos más saturados y texto oscurecido en claro.
- **Cápsula de esferas**: rellena del acento con esferas y contador en `--md-on-primary`; contador en su círculo al inicio; número de esferas por ancho de fila.
- **Carruseles de Ajustes** iguales a Desktop: una sola opción visible, flechas laterales, fit-content centrado.
- **Marca de suspendida**: misma píldora que la sanguijuela en tono ámbar (`--mobile-warning`).
- La cinta de progreso y las esferas del Pomodoro no se tocan.
