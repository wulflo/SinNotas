# Changelog

All notable changes to SinNotas will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/2.0.0.html).

## [Unreleased]

## [0.9.1] - 2026-12-31

### Añadido

- **Filtros guardados y vistas en el diálogo de Páginas**: nueva barra lateral con **Vistas** y **Filtros guardados**. Una combinación se puede guardar como un **filtro con nombre independiente de cualquier vista** y cargarlo o borrarlo desde la lista; **Guardar vista** actualiza la vista cargada y **Guardar como nueva** crea una vista.
- **Edición de condiciones más cómoda**: cada condición se puede **duplicar** y **reordenar** (↑/↓), además de eliminar; el diálogo es más ancho, a dos columnas (barra lateral + editor) y pasa a una columna en pantallas estrechas.
- **Degradado de marca con variación de tono** en los botones sólidos de toda la interfaz de escritorio (acciones primarias, pestañas y navegación activas, controles de Ajustes, Flashcards, Grafo…), derivado del color de acento y con contraste de texto preservado.

### Corregido

- **Búsqueda regex de filtros**: los patrones con acentos (normalización NFC/NFD), saltos de línea en propiedades de lista, clases Unicode (`\p{L}` con flag `u`) y separadores de ruta (`/` y `\`) funcionan de forma consistente entre motores (WebView2/WebKitGTK); los patrones inválidos muestran el error junto al campo en vez de devolver cero resultados en silencio.
- **Diálogo de filtros**: el desplegable de propiedades ya no queda recortado por un scroll interno (ahora hay una sola barra general y el desplegable se abre hacia arriba cuando falta espacio); el anillo de foco de los campos no se trunca; **Cancelar** restaura la vista y el filtro al estado de apertura.

### Cambiado

- El diálogo de Filtros edita un **borrador**: los cambios se aplican a la tabla solo con **Aplicar**; **Cancelar**, clic fuera o Escape descartan, y **Descartar cambios** revierte el borrador sin cerrar.
- Si un filtro guardado lo usan varias vistas, al actualizarlo se pregunta si aplicar los cambios a **todas las vistas** (filtro compartido) o **solo a la vista actual** (copia las condiciones a esa vista).
- Mantenimiento: se eliminó código muerto (exports y archivos sin uso) y la skill de diseño documenta la regla de no anidar scrolls en diálogos y paneles.

## [0.9.0] - 2026-12-27

### Añadido

- **Atajos de selección:** **Ctrl/Cmd+E** selecciona todos los bullets de la página (antes **Ctrl/Cmd+Shift+A**) y **Ctrl/Cmd+A** selecciona todo el contenido del bullet en el que escribes (si el foco no está en un editor de bloque, amplía la selección a toda la página).

### Corregido

- **Buscador dentro de la nota:** al saltar a una coincidencia, el navegador se mueve para centrar el rango de la coincidencia, aunque el bullet completo sea mucho más alto (antes se centraba el bloque completo).
- **Pegado con mucho texto:** los textos de más de 2 000 caracteres ya no se insertan con `execCommand("insertText")` (que fallaba silenciosamente en algunos WebViews); se aplican sobre el modelo Markdown, como la ruta del menú contextual.

### Cambiado

- Los atajos de selección pasan de **Ctrl/Cmd+Shift+A** a **Ctrl/Cmd+E**; el nuevo `spliceTextIntoBlockContent()` vive en `src/editor/block-text-splice.ts`.

## [0.8.9] - 2026-12-24

### Corregido

- **Panel «Propiedades»:** los valores numéricos `0` y `1` ya no se convierten en casillas al reconstruir el panel (eran leídos como booleanos `false`/`true`). `isCheckboxValue()` solo reconoce booleanos explícitos; `isCheckboxChecked()` sigue aceptando `1`/`0` de casillas antiguas. El panel respeta ahora la configuración de los hábitos: «Número» siempre se edita como texto (aunque el valor sea 0, 1, 3, 5…) y «Sí/no» se convierte en casilla solo con valores booleanos, para no sobrescribir un número con `yes`/`no` al guardar.

### Cambiado

- **Estado vacío de Flashcards:** el mensaje lista los formatos actuales (`#card`, `==...==`, `{{...}}` y oclusiones de imagen) y ya no menciona el separador `::`, que no crea tarjeta. El texto se traduce ahora al inglés, chino, coreano e hindi.
- **Guías de usuario:** se corrigen las afirmaciones de que `::` crea tarjeta (`Pregunta :: Respuesta`) y se añaden `{{...}}` y oclusiones de imagen en los formatos de tarjetas.

## [0.8.8] - 2026-12-23

### Añadido

- **Hábitos:** las propiedades YAML de tus diarios se siguen en el tiempo: alta por propiedad, siete tipos de gráfico (línea, área, barras, apiladas, calendario, pastel y medidor), selector de rango (30 días / 90 días / 1 año / Todo), estadísticas (total, media y racha) y borrado. En Mobile los gráficos aparecen bajo el calendario.
- **Plantilla del diario:** una nota normal marcada con `daily-template: true`. El botón «Plantilla» la abre (o la recrea si se borró) y cada diario nuevo clona sus bullets, expande `{{date}}`/`{{title}}` y añade los hábitos activos como propiedades vacías. Es independiente de las plantillas de `templates/`.
- **Papelera de notas:** lo borrado se conserva 7 días en datos de la app, con restaurar, borrar definitivamente y vaciar; buscador incremental y paginación en Ajustes › Avanzado.
- **Bibliografía en Mobile:** botón junto a Calendario; los recursos se ven en tarjetas (portada, tipo, estado, valoración y progreso), una columna en vertical y varias en horizontal.
- **Más atajos:** 32 en total, agrupados en Navegación, Editor, Bullets y selección, Flashcards e Insertar. Nuevos para atrás/adelante, Ajustes, Grafo, Flashcards, Diarios y abrir el diario de hoy; el modal de atajos se genera desde las definiciones.
- **Variantes de tono del acento:** cada sección usa una rotación OKLCH (misma luminosidad y croma) en sus superficies y en los rellenos PNB, con degradados entre la variante y el acento base.
- **Filtros de Páginas:** propiedades inmutables (Título, Ruta, Creación, Actualización y Etiquetas) y operador regex para el título.

### Cambiado

- **«Páginas»** sustituye a «Todas las páginas» y solo lista notas de `pages/`: ni diarios, ni bibliografía, ni la plantilla del diario.
- **Vistas de filtros:** guardar actualiza la vista activa (con aviso de cambios sin guardar y nombre precargado) en vez de duplicarla; el último valor editado se confirma al guardar.
- **Editor de tarjeta:** PNB en campos y acciones, × sin fondo en reposo, «Ir al bloque en la nota» arriba, sin botones de indentación por fila y minieditor con la altura ajustada al contenido.
- **Callouts:** caja tintada sin borde lateral y selector PNB, con borrado de los tipos creados.

### Corregido

- **Teclas de calificación:** el desplegable se sincroniza al restaurar y ya no aparece vacío tras reiniciar.
- **Scroll de la nota:** vuelve a desplazarse con el panel de referencias abierto.
- **Grafo de referencias:** llena el alto de la sección y se redimensiona al cambiar el panel.
- **Plantilla del diario:** no se restaura al arrancar ni aparece en Páginas.
- **Buscador de la nota:** se mantiene visible al desplazar notas largas.

## [0.8.7] - 2026-12-22

### Corregido

- **Flatpak de Flathub:** el binario arrancaba en modo dev e intentaba cargar `http://localhost:1420` («Connection refused») porque el manifest compilaba con `cargo build` sin `tauri/custom-protocol`. Ahora el frontend va incrustado en el ejecutable.

### Añadido

- **Envío a Flathub:** manifest de build desde fuente con módulos de GN y PDFium, fuentes de dependencias (`node-sources.json`, `cargo-sources.json`), `x-checker-data` para detectar releases nuevas y `npm run flatpak:submission` para generar la carpeta que se copia al PR.

## [0.8.6] - 2026-12-19

### Añadido

- **Pestañas en el panel de referencias:** hasta 10 referencias (R1…Rn) más el grafo como pestaña propia (Grafo, o G cuando hay más de 2 R). Solo se monta el contenido de la pestaña activa, que se recuerda entre sesiones; la tira envuelve sin scroll y cada referencia sigue siendo editable.

### Cambiado

- **Editor de tarjeta (PNB):** campos sin borde con superficie hundida, acciones con relleno de acento y la × sin fondo en reposo. Los botones de indentar/desindentar de cada fila desaparecen y arriba queda «Ir al bloque en la nota». La altura del minieditor se ajusta al contenido (también al cambiar el ancho).
- **Grafo de referencias:** ocupa todo el alto de la sección y se redimensiona al cambiar el panel.
- **Scrollbar de referencias:** carril de 6 px en vez de 10.

### Corregido

- **Teclas de calificación:** los desplegables se sincronizan al restaurar los valores guardados, así que no vuelven a verse vacíos tras reiniciar.
- **Scroll de la nota:** con el panel de referencias abierto, la nota principal vuelve a desplazarse.

## [0.8.5] - 2026-12-18

### Añadido

- **Callouts nativos:** un bloque puede llevar icono, título y color propios (`callout::`, `callout-title::`, `callout-icon::`, `callout-color::`) y se pinta como caja tintada en Desktop y Mobile. Se insertan desde **Insertar › Insertar callout** del menú de texto o con **Alt+K**: el selector lista los tipos integrados y los creados por el usuario, permite crear nuevos con nombre, icono vectorial y color, borrar los creados y quitar el callout del bloque.
- **Transiciones suaves:** el cambio de tema o acento usa View Transitions (crossfade de 180 ms) sin animar miles de propiedades a la vez, y al cambiar de sección el panel entra con un fundido (260 ms en Desktop, 240 ms en Mobile), respetando movimiento reducido.

### Cambiado

- **Menú de texto del editor:** «Indentación» agrupa Aumentar/Disminuir sangría e «Insertar» agrupa ecuación, plantilla y callout, en lugar de cinco entradas sueltas.
- **Bibliografía:** la valoración aparece en la esquina de la portada (número + estrella), la píldora de estado pasa a la izquierda con fondo opaco y el icono central crece a 44 px.

### Corregido

- **Imágenes de tarjeta (Mobile):** la URL se valida por esquema antes de asignarla a `img.src` (alertas CodeQL #32 y #33).

### Herramientas

- **Release:** `npm run release:bump -- X.Y.Z` sincroniza todas las fuentes de versión, `src/version-sync.test.ts` lo vigila, el empaquetado Snap/Flatpak se deriva de `package.json` y el `User-Agent` se deriva de la versión del crate.

## [0.8.3] - 2026-12-17

### Corregido

- **Bibliografía:** el diálogo «Añadir recurso» se monta en el body y ya no queda por debajo de la barra lateral; el detalle y el editor de notas siguen el mismo camino.
- **Una nota por ruta:** al guardar una referencia con un id anterior a una recarga del vault se actualiza la entrada vigente en vez de duplicarla, y se reparan los duplicados ya persistidos. Las tarjetas repetidas de Bibliografía desaparecen.
- **Filtros de Todas las páginas:** elegir una sugerencia de propiedad ya no guarda el prefijo escrito (el filtro se truncaba en la última letra o dígito).
- **Mantenimiento:** la limpieza de rutas obsoletas informa solo las rutas que existían y se borraron; la segunda pasada muestra 0.
- **PDF + editor:** el botón «Editor» entra al editor puro sin exigir ocultar antes el editor lateral; la preferencia de vista dividida se conserva.

## [0.8.2] - 2026-12-17

### Añadido

- **Cloze individual con atajo:** `Alt+Mayús+C` envuelve la selección (o el bullet) en `{{…}}` y crea una tarjeta por hueco, igual que `Alt+C` hace con el cloze de bloque `==…==`. Configurable en Ajustes › Atajos.
- **Lista numerada en Mobile:** botón en la cabecera del editor de nota que alterna bullets ↔ numeración jerárquica con la misma preferencia que Desktop.

### Cambiado

- **Todas las páginas:** el texto de la tabla usa el tamaño del listado de Recientes; las píldoras de etiquetas, entrantes y salientes quedan al 80 %.
- **Fuente de la interfaz:** los controles nativos (`button`, `input`, `select`, `textarea`) heredan la fuente elegida por el usuario en Desktop y Mobile.

### Corregido

- **Buscador de la nota:** la barra de buscar/reemplazar se mantiene visible al desplazar notas largas.
- **Editor de nota Mobile:** respeta la barra de estado de Android, edita sin recuadro de campo y no deja el bloque entero seleccionado al entrar en edición.
- **Caché de metadatos:** no sigue un `.sinnotas` enlazado al escribir la caché de la bóveda.
- **Dependencias:** `serde_json` 1.0.157, que corrige RUSTSEC-2026-0659, RUSTSEC-2026-0649 y RUSTSEC-2026-0650.

### Documentación

- Auditoría FSRS-7 rehecha contra el código actual y sección FSRS de `docs/SinNotas.md` actualizada.

## [0.8.1] - 2026-12-17

### Añadido

- **Alternar bullets y lista numerada:** botón en la barra superior que convierte los marcadores del outliner en una lista indentada jerárquica (`1`, `1.1`, `1.1a`…), alternando número, número, letra, letra por nivel. El modo se recuerda en el dispositivo.
- **Plantillas de la bóveda:** una nota normal se convierte en plantilla desde el menú contextual de Todas las páginas (se mueve a `templates/`, la fila muestra una «P» y la colección opcional se guarda en `template-collection` del frontmatter). Se desconvierte devolviéndola a notas. Se insertan desde el editor con **Insertar plantilla** (menú de texto, `/` o el atajo configurable `insertTemplate`, Alt+T por defecto) clonando su árbol de bullets con jerarquía, ids nuevos y sin acumular páginas en memoria.
- **Selector y gestor de plantillas:** buscador, agrupación por colecciones y subcolecciones (con totales), renombrar/borrar colecciones (borrar una no borra plantillas: las promueve), cambiar la colección de una plantilla, eliminarla o insertarla, crear colecciones y mover plantillas por arrastre entre colecciones.
- **Exportación global en Todas las páginas:** botón «Exportar (N)» para la selección, con orden alfabético por defecto, reordenación manual por arrastre (intercambiar o, con Shift, colocar debajo) cuando hay menos de 100 notas, precarga por lotes con progreso y memoria acotada aunque se exporten miles de notas.
- **Limpieza de rutas obsoletas de `.sinnotas`:** botón en Ajustes › Avanzado › Mantenimiento que retira el historial antiguo de revisiones, la caché incremental vieja, el índice antiguo de tarjetas y los archivos planos ya migrados (`review-stats.txt`, `focus-stats.txt`, `review-ring.txt`, `pomodoro-state.txt`). No toca notas, mazos ni las estadísticas mensuales vigentes.
- **Estado del Pomodoro en la caché local:** `pomodoro-state.txt` deja de escribirse en la bóveda; el temporizador vive en el directorio de datos de la app (como el ring de deshacer), con migración one-shot del archivo antiguo. La bóveda queda solo con logs de repaso/enfoque.
- **Cloze por llaves como tarjetas separadas:** cada `{{texto}}` (también `{{c1::texto}}` o `{{cloze texto}}`) genera su propia tarjeta y solo se oculta su eliminación; las hermanas del mismo bloque se entierran en la sesión. `==...==` conserva una única tarjeta por bloque con todos los huecos, y `{{query …}}` sigue siendo una consulta. Nueva opción **Huecos Cloze individuales ({{...}})** en el submenú Flashcards del menú contextual.

### Cambiado

- **Atajos por defecto:** buscar en la omnibar pasa a **Alt+S**, insertar plantilla a **Alt+T**, quitar flashcards a **Alt+Shift+T** y se añade **Alt+C** para crear una tarjeta cloze desde la selección. Todos siguen siendo configurables en Ajustes › Atajos.
- **Entierro de hermanas:** solo afecta a tarjetas reales del mismo bloque (regiones de oclusión o eliminaciones `{{…}}`); los bullets independientes de una misma nota ya no se entierran entre sí.
- **Radios de superficies flotantes:** menús contextuales, desplegables y diálogos comparten el radio de Configuración; la paginación de Todas las páginas y el pie del selector de plantillas siguen PNB.

### Corregido

- **Arranque con la pestaña de Ajustes guardada:** restaurar «Flashcards» (u otra pestaña que depende de paneles aún no configurados) al inicio impedía abrir la app; la restauración se difiere al final de la inicialización.
- **Todas las páginas:** la celda de acciones vuelve a ser una celda de tabla (ya no flota sobre las columnas vecinas), la cabecera de Acciones dejó de estar fija sobre otras columnas, la paginación usa PNB y no duplica la línea final de la tabla.
- **Mobile:** el botón interno de la tarjeta de página ya no pinta un recuadro cuadrado sobre la tarjeta redondeada.
- **YAML de propiedades:** un frontmatter residual en estilo de flujo (`{…}`) se reescribe como bloque al editar propiedades.
- **Lista numerada:** el marcador numerado ya no se superpone al indicador de propiedades ni al texto; el handle reconoce su ancho.
- **CI:** stack overflow del Drop recursivo del test de profundidad (desmontaje iterativo) y avisos de clippy corregidos.

## [0.8.0] - 2026-12-14

### Añadido

- **Listado de tarjetas renovado:** tabla de una fila por tarjeta con columnas redimensionables y ordenables desde la cabecera, filtros por grupos AND/OR (estado nueva/aprendizaje/joven/madura/suspendida, suspensión, sanguijuela y vencimiento), menú contextual tokenizado, selección múltiple (Ctrl/Cmd y Shift) y suspender/reactivar por tarjeta.
- **Cinco idiomas de interfaz:** coreano e hindi además de español, inglés y chino, con diccionarios completos, detección del idioma del sistema y bóveda semilla localizada al idioma del usuario.
- **Buscador de la nota con reemplazo:** reemplazar la coincidencia actual o todas, con opciones de distinguir mayúsculas y palabra completa.
- **Protocolo E2E como skill:** verificación funcional exhaustiva de Desktop, Mobile y matriz común, con cobertura automática de todos los controles.
- **Protocolo PNB** (controles sin borde ni sombra, contraste por superficie) documentado en la skill de diseño y aplicado a las vistas.

- **Todas las páginas:** columna de selección múltiple con acción «Añadir propiedad (N)» para aplicar una propiedad YAML a varias notas; botón «Nueva nota» que pide el nombre y conserva las propiedades del filtro activo; exportación a texto desde la columna de acciones; iconos de acciones tokenizados (sin emoji); columnas «Etiquetas», «Enlaces entrantes» y «Enlaces salientes» (ocultables desde Columnas) con chips acotados.
- **Filtros booleanos por grupos:** el filtro de propiedades de «Todas las páginas» es un árbol con grupos AND/OR anidados (cada grupo elige «Todas» o «Alguna» de sus condiciones) y se pueden guardar combinaciones con nombre como vistas reutilizables. Los filtros planos anteriores se migran automáticamente.
- **Límites diarios de repaso:** por mazo («Nuevas por día» y «Máximo de repasos por día», 0 = sin límite) o globales para el mazo «Todos»; la cola descuenta las tarjetas ya vistas hoy a partir de `last-reviewed`, sin contadores ni archivos extra.
- **Sanguijuelas:** umbral configurable (8 por defecto, por mazo o global). Al alcanzarlo, la nota se marca con `leech: true` en su Markdown, se avisa y la tarjeta sigue en la cola con un indicador visible en el explorador y durante el repaso; «Reactivar» quita la marca.
- **Propiedades checklist:** una columna de propiedad puede ser `text` o `checklist` (se elige al crearla); la checklist escribe `yes`/`no` y se muestra como casilla.
- **Consultas del editor:** `{{query prop:clave=valor}}` filtra por propiedad YAML (también `prop:clave` para no vacías), incluidas las de tipo checklist; al escribir dentro de `{{query …}}` aparece un autocompletado con claves/valores de propiedad y títulos, sin cambiar la sintaxis.
- **Propiedades gráficas en el editor:** el panel «Propiedades» (siempre presente, discreto) muestra una fila por propiedad con nombre, valor, tipo **Texto/Casilla** y borrar, más «+ Añadir propiedad». Guarda al salir del campo o con Ctrl/Cmd+Enter; las claves anidadas se conservan intactas y `pinned` queda fuera.

### Corregido

- **Entierro de hermanas:** ya no vacía la sesión cuando la hermana era la única tarjeta pendiente.
- **Pomodoro:** un estado guardado corrupto ya no bloquea el reloj; el tiempo omite las horas cuando no hacen falta y los descansos muestran su nombre completo.
- **Pruebas FSRS/scheduler:** dejan de depender de la hora real.
- **Panel de referencias:** punto de corte en 960 px, apilado debajo de la nota y sin línea divisoria fantasma al cerrarse.

- **`pinned`/`pinned-at`:** se escriben como YAML estándar (`:`), con lectura tolerante del formato antiguo `::`; siguen excluidos del editor de propiedades.
- **Todas las páginas:** el contador concuerda en número (`1 página`, `0 páginas`); iconos de columnas y filtro simétricos; los chips de filtro activo llevan borde de acento visible.
- **Añadir filtro escribiendo la propiedad:** ya no exige pulsar la sugerencia del buscador; el nombre escrito a mano se acepta igual que en el diálogo de columnas.
- **Filtros y menús emergentes:** los conectores booleanos van en minúsculas (`and`/`or`) y se redujo el padding de las opciones de menú (selects, menú contextual, resultados de búsqueda y acciones del constructor de filtros).

## [0.7.6] - 2026-12-05

### Corregido

- **Bucle de escaneo en Ajustes › Repaso:** `renderFlashcardPagesFilter()`
  ignoraba su parámetro `scanVault`; el `onDone` del escaneo volvía a pedir
  otro escaneo cuando el índice derivado entregaba tarjetas sin poblar la caché
  del loader, hasta desbordar la pila (`RangeError: Maximum call stack size
  exceeded`) y disparar el cierre del diálogo. La segunda pasada ya no
  reescanea y pinta con lo que el manager tiene. Las acciones y escaneos de
  mazos capturan además sus rechazos (`runDeckAction`, `runFlashcardScan`).
- **Contadores de Flashcards inconsistentes (Tauri):** la ventana del índice
  escaneaba notas del arranque metadata-only sin hidratar sus bloques; con
  hidratación parcial el contador oscilaba (2→1→2) y tras «Sincronizar cambios
  de bóveda» quedaba en 0. `loadFlashcardsFromIndex` hidrata las notas secas
  antes de escanear y, si alguna sigue seca, devuelve `null` para que el
  escaneo completo (con hidratación por lotes) se encargue.
- **Selector «Orden de repaso»:** el menú resaltaba siempre la primera opción
  aunque el valor elegido fuera otro; ahora abre en la opción seleccionada. El
  orden en sí ya se aplicaba a la cola.
- **Placeholder de carga pegado en Flashcards:** si el escaneo terminaba o se
  cancelaba, «Preparando flashcards… %» podía quedarse pintado hasta cambiar de
  sección y volver; ahora, si el placeholder llegó a mostrarse, el asentamiento
  del escaneo repinta el estado real.
- **Archivos de mazos ilegibles:** `read_flashcard_deck_files` omite un archivo
  dañado (con aviso en el log) en vez de tumbar la colección entera, con tope
  de 1000 archivos.

### Release

- Versión alineada a **0.7.6** en `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `snapcraft.yaml`, Flatpak metainfo, `USER_AGENT`, README, README.es, `CONTRIBUTING.md`, `docs/SinNotas.md`, `CHANGELOG.md` y `Estructure`.

### Acta de decisiones — repasos sin JSON, Pomodoro compartido y Mobile con sidebar

Decisiones congeladas para la implementación (F0.7). No describen código ya
existente: sustituyen al historial `SINNOTAS-REVIEW-LOG:v1` y al experimento
`C1`/`R2` descartado.

- **D1 · Sin retrocompatibilidad.** No se migran ni se respaldan los formatos
  viejos (`C1`/`R2`, bloques `SINNOTAS-REVIEW-LOG`, JSON de repasos). Los
  bloques viejos se eliminan; no se leen eventos antiguos.
- **D2 · Estadísticas sin identidad de tarjeta.** Solo contadores numéricos por
  fecha, hora y dispositivo; sin `cardId`, `pageId` ni texto.
- **D3 · Ring global de 100.** Un único archivo de deshacer/rehacer con un
  máximo de 100 registros; al añadir el 101 se descarta el más antiguo.
- **D4 · Borrar FSRS no borra estadísticas.** El reset FSRS solo purga las
  entradas de ese `cardId` del ring; el historial numérico no se rebobina.
- **D5 · Borrar historial sí borra estadísticas y ring** por ámbito
  (`all`/`previous`/`current`), de forma destructiva y sin backup.
- **D6 · Nada de JSON para repasos ni Pomodoro.** Archivos de texto plano con
  líneas delimitadas y escritura atómica.
- **D7 · Mobile con sidebar lateral real.** Sin `role="dialog"` permanente ni
  scrim a pantalla completa; navegación lateral persistente/colapsable.
- **D8 · Se purga el “átomo de progreso”.** Fuera puntos, fórmulas, moléculas,
  SVG, CSS, i18n, recompensa por tarea y tests asociados.
- **D9 · Pomodoro compartido Desktop ↔ Mobile.** Un archivo de estado pequeño y
  contadores anónimos; la barra de Mobile refleja el estado compartido.
- **D10 · Markdown sigue siendo la fuente de verdad** de tarjetas y FSRS. Los
  almacenes nuevos solo guardan estadísticas y ring; nunca texto de tarjeta.

## [0.7.5] - 2026-12-05

### Android / SAF

- **`active_root()` falla claro en SAF:** devuelve un error explícito en vez de `Ok("")`; ningún comando puede resolver rutas contra el directorio actual en Android. Debe usarse `active_storage()`.
- **Código muerto:** se quitaron los `active_root()` sin uso de `read_pages_cached` y `graph_links`; `pdf_import` responde en Android con su mensaje propio antes de tocar la raíz.
- **Revisiones legacy:** `migrateLegacyRevisions()` se salta en bóvedas SAF y conserva el `localStorage` (Mobile no muestra historial de páginas), sin errores por nota ni reintentos en cada arranque. `write_page_revisions` queda como operación de escritorio.

### Release

- Versión alineada a **0.7.5** en `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `snapcraft.yaml`, Flatpak metainfo, `USER_AGENT`, README, README.es, `CONTRIBUTING.md`, `docs/SinNotas.md`, `CHANGELOG.md` y `Estructure`.

## [0.7.4] - 2026-12-05

### Mazos

- **Un archivo por mazo:** `.sinnotas/flashcards/decks.<id>.json` guarda el mazo completo con su FSRS y, si se borró, su `deletedAt` como lápida. Crear, renombrar, editar o borrar toca un solo archivo pequeño.
- **Fusión al leer:** se combinan el legacy `decks.json` (solo lectura, nunca se reescribe) y todos los `decks.*.json`, incluidas las copias de conflicto del sincronizador; gana `updatedAt` y las lápidas mandan sobre ediciones anteriores.
- **Android SAF:** listado por `list_internal_files` (índice SAF) y escritura por `write_flashcard_deck_file` con MIME JSON y ruta fija validada en Rust. No se borran archivos.

### Índice de tarjetas

- **Sin corrupción por concurrencia:** `REPETITION_INDEX_WRITE_LOCK` serializa el read-modify-write de `save_page` y del watcher; el lock se recupera si quedó envenenado.
- **Sin índice parcial permanente:** si el binario es ilegible o de otro esquema se reconstruye completo desde la caché de metadatos y se guarda; ya no se escribe solo la nota actual con la huella del vault entero.
- **Memoria acotada:** la deserialización bincode usa `.with_limit(bytes.len())`; una longitud corrupta no puede forzar una reserva gigante.
- **Topes coherentes:** `fits_limits()` (entradas y bytes) evita escribir un binario que la lectura rechazaría; `REPETITION_INDEX_OVERFLOW` desactiva la reconstrucción hasta reiniciar si la bóveda no cabe.

### Interfaz

- **Conteos de mazos estables:** un escaneo filtrado por mazo conserva los conteos de las demás notas y `existingTitles` poda las notas borradas; mosaicos y selectores dejan de alternar entre el total real y 0.
- **Splash por superficie:** `SurfaceSplash` aparece solo si la carga supera 150 ms (mínimo visible 320 ms), con engranaje en Ajustes y abanico de cartas en Flashcards; distinto del splash de arranque y sin bloquear la interacción.

### Seguridad

- **Archivos internos como datos:** ids del ring sin caracteres de control, fechas ISO estrictas en snapshots, nombres de mazo ≤80 y títulos ≤512 caracteres de una línea. Un payload inyectado en un `.txt` o en los mazos se rechaza o queda como texto inerte; no hay `eval`/`new Function` sobre contenido de archivos.

### Release

- Versión alineada a **0.7.4** en `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `snapcraft.yaml`, Flatpak metainfo, `USER_AGENT`, README, README.es, `CONTRIBUTING.md`, `docs/SinNotas.md`, `CHANGELOG.md` y `Estructure`.

## [0.7.3] - 2026-12-04

### Escritorio (Windows)

- **Arrastrar bullets, tarjetas Kanban y columnas de tabla:** `dragDropEnabled: false` en la ventana de Tauri para que WebView2 use el HTML5 drag & drop; el manejador nativo lo bloqueaba en todas las builds de Windows (EXE y MSIX), no solo en una.
- **Soltar imágenes:** el camino nativo `onDragDropEvent` se sustituye por el `drop` HTML5 (`dataTransfer.files` → `save_image`); fuera del editor se cancela el gesto para que el WebView no navegue al archivo.

### Ajustes

- **Actividad del repaso:** se elimina el ajuste «Estilo del heatmap» (Color de acento / Clásico verde), ya sin uso desde que la vista es el quipu; el quipu usa siempre el acento. Solo queda «Mostrar desde».

### Mobile

- **Menú Inicio rediseñado:** lista de navegación plana (filas de 50 px, icono de 34 px con el tono de cada sección y acento reservado a Ajustes) en lugar de tarjetas de 64 px con borde; las 10 entradas caben sin scroll en 670 px.

### Release

- Versión alineada a **0.7.3** en `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `snapcraft.yaml`, Flatpak metainfo, `USER_AGENT`, README, README.es, `CONTRIBUTING.md`, `docs/SinNotas.md`, `CHANGELOG.md` y `Estructure`.

## [0.7.2] - 2026-12-04

### Android / SAF

- **Progreso `.txt` sin `.json` duplicados:** `progress_file_mime_type()` elige `text/plain`
  para `.txt` y `application/json` para `.json`, evitando que SAF añada `.json`.
- **Borrar/renombrar en SAF:** `delete_page` y `rename_page` delegan a `active_storage()`
  en bóvedas SAF; `VaultStore.deletePage()` restaura la nota y sus revisiones si el IPC falla.
- **«Páginas y diarios» no revierten:** `syncFromDiskIfIdle()` no recarga con `pageSheet`
  abierto ni con guardados pendientes; `closePageEditor()` vierte los guardados diferidos.
- **«Mostrar respuesta» sin taps perdidos:** `isReviewActionBlockedByBusy()` permite `reveal`
  durante persistencia; `reveal()` no se bloquea por `historyActionInFlight`.
- **Purga legacy segura:** `legacy_purge_deletion_paths()` solo borra los cuatro archivos
  legacy declarados, nunca `progress/reviews/` ni los `.txt` mensuales.
- **Android 13+ / SAF:** parche `scripts/patch-android-documentfile.mjs` añade
  `androidx.documentfile:documentfile:1.0.1`; safe area v2 sin `OnBackInvokedCallback`.

### Release

- Versión alineada a **0.7.2** en `package.json`, `package-lock.json`, `tauri.conf.json`,
  `Cargo.toml`, `Cargo.lock`, `snapcraft.yaml`, Flatpak metainfo, `USER_AGENT`, README,
  README.es, `CONTRIBUTING.md`, `docs/SinNotas.md`, `CHANGELOG.md`, `Estructure` y
  `release.yml` (también comprueba `package-lock.json`).

## [0.7.1] - 2026-12-04

### Correcciones

- **Asset semilla**: `SEED_IMAGE_URL` compartido (`src/services/seed-image.ts`)
  e `installSeedImage`; la tarjeta de oclusión de la nota semilla ya no da 404
  en builds Desktop/Tauri empaquetados. Test de regresión y comprobación
  post-build en CI.
- **Nota de bienvenida**: enumera las nueve vistas y hay test que lo protege.
- **Lector PDF**: todos los estados de `PdfReaderView.setStatus()` pasan por
  `translate()`; claves es/en/zh y test estático que prohíbe literales crudos.
- **Todas las páginas**: el menú de **Columnas** vuelve a abrirse hacia la
  derecha. Al agrupar los botones a la izquierda del toolbar, el anclaje
  `right: 0` lo sacaba del viewport; test de regresión añadido.

### Pomodoro: guardar el foco solo al completar la etapa

- Nueva preferencia `sinnotas-pomodoro-focus-save-mode` (`on-complete` por
  defecto, `continuous` heredado), con control en Ajustes › Enfoque › Pomodoro
  y en el Pomodoro de Mobile; traducciones es/en/zh.
- En `on-complete`, pausar/saltar/reiniciar no escriben en la fuente mensual;
  completar una etapa registra segundos y sesión una sola vez, atribuidos al
  instante de terminación. `continuous` queda intacto.
- `FocusCommitTracker` compartido por Desktop y Mobile (`pomodoro.ts`). El foco
  parcial no se persiste si se cierra la app antes de completar (documentado en
  la ayuda del ajuste).
- Tests en `pomodoro.test.ts` y `pomodoro-web.test.ts`; no cambia el contrato
  mensual ni `parseFocusStats`/`serializeFocusStats`. Guías ES/EN actualizadas.

### Pomodoro: reloj estable en Desktop y Mobile

- El reloj muestra `HH:MM:SS` con segundos enteros; antes podía dejar ver
  decimales (`04:58.99599999999998`). Helper `formatPomodoroClock()` compartido
  por las dos superficies.
- El heartbeat de cada 5 s, la pausa/reanudación y el cambio de dueño guardan
  los segundos restantes reales: la cuenta ya no vuelve de `24:55` a `25:00`.
  Se escriben enteros para no corromper `pomodoro-state.txt`.
- La recolección de fases completadas y el log mensual de foco no cambian: hay
  un test que simula heartbeats y comprueba `completedSessions` en el texto.
- `docs/FORMATO-POMODORO.md` aclara que `remainingSeconds` es un entero.

### Editor: quitar encabezados

- Nueva opción **Quitar encabezado** en el submenú **Encabezado / Heading** del
  menú contextual; **Limpiar formato** también elimina la propiedad `heading::`.
- Traducciones es/en/zh y guías de usuario actualizadas.

### Verificación

- `npm test` 1033/1033; `npx tsc --noEmit`; `node scripts/check-doc-drift.mjs`
  sin desvío; `git diff --check`. Revisado en web Desktop y Mobile; pendiente
  la comprobación nativa en Tauri.

## [0.7.0] - 2026-12-02

### Arquitectura completa de historial FSRS en Markdown

- **Fuente de verdad**: Markdown con bloque `SINNOTAS-REVIEW-LOG:v1` machine-owned
- **Caché derivada**: `.sinnotas/progress/reviews-index.bin` (schema v1, reconstruible)
- **Legado**: `reviews.json` queda como backup opcional, no fuente crítica
- **Sin partición por dispositivo**: `deviceId` autoría y filtro undo/redo, no división de índice

### Fases 1-10 completadas

- Fase 1: Formato `SINNOTAS-REVIEW-LOG:v1` y validador `isReviewLogEvent()`
- Fase 2: Parser/serializer seguro (BOM/CRLF, líneas inválidas, dedupe)
- Fase 3: Ocultación en renderizados Desktop/Mobile/Flashcards
- Fase 4: Migración JSON→Markdown (`convertLegacyReviewEvent`, `buildReviewLogMigration`)
- Fase 5: Índice derivado `.bin` con schema v1 independiente
- Fase 6: `ReviewProgressStore` lee/escribe desde Markdown
- Fase 7: Heatmap/quipu/analytics con origen derivado
- Fase 8: Mantenimiento "Borrar historial" en Ajustes
- Fase 9: Documentación e índice técnico actualizados
- Fase 10: 16 verificaciones técnicas ✅ (tests, tsc, clippy, build, drift)

### Verificación técnica

- `npx tsc --noEmit` ✅ (sin errores)
- `npm test` ✅ **940 tests / 112 files**
- `cargo test --lib --locked` ✅ **140 passed, 1 ignored**
- `cargo clippy -- -D warnings` ✅ (sin warnings)
- `npm run build` ✅ (build production exitoso)
- `node scripts/check-doc-drift.mjs` ✅ (sin drift)
- `git diff --check` ✅ (sin errores de formato)
