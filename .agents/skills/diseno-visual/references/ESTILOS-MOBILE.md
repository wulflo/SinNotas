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

No se repiten las decisiones que ya están en `ESTILOS-DESKTOP.md`
→ «Registro de decisiones»: aquí quedan solo las propias de Mobile o las que
no tienen equivalente en Desktop.

| Necesidad | Solución probada |
| --- | --- |
| Ocultar controles en móvil | `body.mobile-full-editor <selector> { display:none }` con ID para ganar especificidad sobre `style.css`. |
| Contexto del bullet padre | En escritorio (`.flashcard-parent-context`) es texto plano: sin borde, fondo, radio ni padding, con la misma tipografía que la nota contenedora. En review/móvil (`.mobile-parent-context`) aplica el mismo criterio: texto plano, sin caja, con `font-size` y color de `.mobile-card-source`. `describeParentBlock()` devuelve Markdown renderizado y saneado (wikilinks, negritas, código), truncado a 10 palabras; la caja usa `width: fit-content` para no ocupar toda la tarjeta, con `overflow-wrap:anywhere` y `max-width:100%` para que el texto largo no rompa el layout. Los `.markdown-wikilink` siguen renderizándose pero heredan el color del texto dentro de `#view-flashcards` y del modo review (`.mobile-review`), sin subrayado de color. |
| Editor de tarjeta (escritorio = review) | `#card-editor-overlay` y `.mobile-editor-scrim[data-editor]` son el mismo patrón: cabecera y pie fijos, solo `.card-editor-body` / `.mobile-editor-scroll` desplaza (`overscroll-behavior:contain`). El carril lleva `scrollbar-gutter:stable` + `padding-right:20px` (como `.settings-tab-panel`) para que la barra no quede pegada a los campos. Cada campo es una caja distinguishable: superficie `--ls-bg-secondary` (`--mobile-bg-soft` en review), borde `1px` con `--ls-border-color`, radio 12 px, padding `12px 13px`, `min-height:86px` y foco con anillo de 3 px del acento (`box-shadow`, sin `outline`). Las filas de bullets usan las mismas cajas con `padding:8px 10px`, `min-height:44px` y botones de 32 px (`--ls-control-height-sm`). Pie con separador, `gap:9px` y botones de 46 px / `padding:10px 18px`. **Ojo:** `--ls-border` no existe en este repo: usarlo deja el borde en 0 px y los campos parecen texto suelto sobre el diálogo (medido: fondo del campo igual al del diálogo y borde `0px`). |
| Cintas de progreso (Mobile) | Bajo el topbar, **una sola fila centrada al 50 % del ancho** de esferas alternadas: grande (radio 8 px) del Pomodoro, pequeña (radio 4 px) del contador, con separación y padding lateral. El número de esferas se calcula según el ancho disponible (`ResizeObserver`) y se tiñen **por índice** de izquierda a derecha, como la píldora de 34 cuentas. Las del contador usan `--ls-accent-hue-1` (giro de 26° del acento); las del Pomodoro respetan la fase (enfoque rojo→verde, progresivo azul→verde, descanso verde→rojo). |
| Botones compactos de pie (Mobile) | Los botones del pie de FSRS y de «Borrar tareas completadas» (Completadas) comparten el mismo patrón: `min-height: var(--ls-control-height-sm)` (32 px), `padding: 6px 12px`, `border-radius: var(--ls-radius-sm)` (10 px), `font-size: var(--ls-font-size-control)` (13 px) y borde tokenizado (`--md-outline-variant`). Sin `box-shadow` en el botón principal; los estados vacíos no dejan hueco entre «Aplicar recálculo» y el pie. |
| Alta de tareas (Mobile) | El botón «+» va en la cabecera de la columna, junto a la flecha de cambio de estado, con el mismo tamaño (28 px), borde tokenizado y radio 8 px. Abre un menú con campo de texto y calendario propio `.mobile-task-date-trigger` + `.mobile-task-calendar` (`.journal-calendar-*`, no `input[type="date"]` ni calendario del SO; tokenizado, `.mobile-task-add-menu` + `.mobile-task-menu-item` + `input` + `.mobile-task-date-trigger` `border-color:var(--ls-accent)`, menú `border-radius:var(--mobile-radius)`, subsecciones `border-radius:var(--ls-radius-sm,10px)`, fuente `--ls-font-size-control`, `is-selected`, ampliado `width:70%; max-width:360px; margin:8px auto 0` (70% del menú, con tope en pantallas anchas); `openNewTaskForm` usa `selectedDate` → `task-due::`. La tarea se crea en el diario de la fecha elegida **con el prefijo del estado visible** (TODO/DOING/DONE), no siempre TODO. El menú contextual de la tarjeta ya no incluye «Añadir tarea hoy». |
| Estilo unificado de secciones (Mobile) | La superficie de sección (`.mobile-section-view-body`, `.mobile-card`) conserva su identidad: borde de acento mezclado y fondo elevado. Dentro de ella, **todos** los controles siguen una sola jerarquía: borde neutro `--mobile-border` en reposo y `--mobile-accent` solo en activo/seleccionado/foco (tema, acento, idioma, acciones de Ajustes, mazos, páginas, tareas, enfoque, retención, estadísticas). Fondos por rol: contenedores `--mobile-bg-elevated`, controles `--mobile-bg-soft`, activo `color-mix(accent 16%, elevated)`. El borde derecho de `.mobile-sidebar` es un degradado horizontal suave hacia el acento (sin línea dura). Reglas al final de `mobile.css`; sin elementos nuevos, solo color/fondo/grosor. Profundidad global: `--mobile-bevel` (brillo interior arriba + sombra interior abajo) y `--mobile-elev-1/2/3` aplicados por rol a superficies, tarjetas, botones, campos y etiquetas; excluidas las esferas del Pomodoro y la cinta de progreso. |
| Menú Inicio (Mobile) | Orden de `.mobile-sidebar-sections`: Repaso, Ajustes, Pomodoro, Mazos, Aprendizaje, Páginas y diarios, Tareas, Enfoque y repasos, Retención, Acerca de. `Aprendizaje` es `.mobile-learning-toggle[data-action="toggle-learning"]`, no `data-section`. **Lista de navegación plana** (patrón aprobado): filas de 50 px (`.mobile-sidebar-action` `min-height:48px`, padding `7px 10px`, radio 12 px, borde y fondo transparentes, `gap:4px` en la rejilla) para que las 10 entradas quepan sin scroll en 670 px de alto (antes: tarjetas de 64 px con borde de acento = 748 px y scroll). El tono por sección (giro de **5° por posición**, `hexToHsl` en `review-app.ts` → `--sidebar-tone`, porque `oklch(from …)` dentro de `color-mix` falla en WebView) vive **solo en el icono** de 34 px (fondo al 12 %), no en el borde; el acento pleno se reserva para `.mobile-sidebar-action--accent` (Ajustes: fondo al 10 %, texto e icono en `--mobile-accent`). Etiqueta `strong` 14 px/600. Sin `filter: brightness()`: la superficie la dan los tokens (`--mobile-bg-elevated`/`--mobile-bg`). Hover/foco con state layer M3 (`box-shadow: inset 0 0 0 100vmax color-mix(currentColor 8–10%)`). |
| Topbar compartido (Mobile) | El `<header class="mobile-header">` es común a todas las secciones: a la izquierda «Sin Notas / Vault local» (el logo abre **Inicio**, el único cambio de sección); en Repaso, a la derecha el selector de mazo y deshacer/rehacer; en el resto, una **píldula con el nombre de la sección** (`.mobile-section-chip`) y esos controles ocultos con `[hidden]`. No hay botón «Volver» ni breadcrumb «Mobile / …»: el nombre vive solo en la píldula. Al abrir una sección, ocultar también las acciones de repaso; al volver a Repaso, restaurarlas. |
| Tarjeta de repaso (Mobile) | `.mobile-card` lleva **borde notorio** (`2px` con acento mezclado) y la profundidad global del sistema `--mobile-bevel` + `--mobile-elev-*` (bisel interior y elevación); el halo antiguo `var(--mobile-shadow)` sigue descartado. La superficie alrededor queda transparente. Verificado con `getComputedStyle(...).boxShadow`. |
| Imagen en flashcard (3 tipos) | `formatChildAnswerList()` emite `<img class="flashcard-child-image" data-image-source="…">`; CSS `display:block` + `max-width:100%` + `max-height:min(52vh,520px)` hace que el texto baje y nada desborde. Aplica a los 3 tipos de la matriz (`basic #card`, `cloze ==…==`, `oclusión`). Mismo comportamiento en `mobile.css` bajo `.mobile-question/.mobile-answer`. |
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

## Actualizaciones (2026-12-17)

- **PNB en Mobile**: los **contenedores conservan su borde** (panel de sección, tarjeta, hoja, columna); el **contenido de dentro** sigue el protocolo: sin borde ni sombra, contraste por superficie de acento (opciones de Ajustes, filas de mazos, tarjetas de tarea, campos FSRS, acciones de página).
- **Oscuro**: las opciones de Ajustes pasan de acento 10/14 % sobre `--mobile-bg` a 14/18 % sobre `--mobile-bg-soft` (contraste con el contenedor 1,13:1 → 1,28:1). `--pnb-fill` no existe en Mobile: usar `--mobile-accent` y `--mobile-bg-soft/elevated`.
- **Editor de nota**: el título y los bullets en edición no muestran caja, fondo ni anillo de foco (se editan en su sitio, como Desktop). El ajuste de texto no debe entrar en KaTeX (`:not(.katex):not(.katex *)`): sus spans necesitan `white-space: nowrap`.
- **Markdown enriquecido**: código en línea/bloque y matemáticas con los mismos estilos que Desktop portados a tokens Mobile (mono, superficie, radio 8 px); `==resaltado==` con tinte de acento (no el amarillo del navegador); negritas teñidas de acento; wikilinks en color de acento **sin subrayado**.
- **Contraste**: el texto del logo se elige por WCAG sobre los extremos del degradado (`mobile/contrast.ts`) y la cápsula de repaso mide ≥4,60:1 en los 10 acentos × 2 temas.
- **Idiomas**: los nombres se muestran siempre en su propio idioma (`data-i18n-skip`) y el aviso de calidad de traducción solo aparece con ko/zh/hi.
