# Protocolo E2E - Desktop

Superficie: `src/desktop.ts` + `index.html` + `src/style.css`. Los ids citados
son controles reales de `index.html` (ver `INVENTARIO.md`). Los procesos que no
tienen id se describen por su flujo.

## 1. Arranque, ventana y bóveda

- [ ] Arranque en frío (sin localStorage): aparece el splash, luego la app con
  la bóveda semilla en el idioma del sistema. Sin errores en consola.
- [ ] Segundo arranque: se carga la bóveda guardada y la última vista.
- [ ] `btn-toggle-sidebar` (`Ctrl+B`) colapsa/expande la sidebar y conserva el
  rail.
- [ ] `btn-toggle-sidebar-corner` hace lo mismo desde la esquina.
- [ ] `btn-window-minimize`, `btn-window-maximize`, `btn-window-close` (solo
  Tauri) funcionan y restauran la geometría.
- [ ] `btn-history-back` / `btn-history-forward` recorren las notas abiertas y
  se deshabilitan en los extremos.
- [ ] `btn-select-vault` abre el gestor; `btn-close-vault-manager` lo cierra.
- [ ] `btn-add-vault` registra otra carpeta, la abre y al volver a la anterior
  cada bóveda conserva sus notas (aislamiento).
- [ ] Abrir una bóveda SAF/local vacía siembra la semilla traducida.
- [ ] Renombrar/borrar una bóveda desde el gestor no rompe la activa.

## 2. Sidebar izquierda

- [ ] Rail: `nav-editor`, `nav-journals`, `nav-graph`, `nav-all-pages`,
  `nav-pdf`, `nav-flashcards`, `nav-bibliography`, `nav-kanban`,
  `nav-productivity` cambian de vista y marcan el activo.
- [ ] `btn-settings-toggle` abre Ajustes; el tooltip aparece al enfocar.
- [ ] Carrusel: `sidebar-panel-prev`, `sidebar-recent-tab`, `sidebar-pinned-tab`,
  `sidebar-search-tab`, `sidebar-panel-next` ciclan Recientes → Fijadas →
  Buscar, con una sola pestaña visible.
- [ ] Recientes muestra las últimas notas abiertas (tope 20); Fijadas solo las
  marcadas y ambas conservan el scroll al cambiar.
- [ ] `sidebar-search-input`: busca al escribir, mantiene el foco, flechas
  mueven la selección y Enter abre.
- [ ] Resultados: crear nota (sin badge redundante), coincidencias por título,
  etiquetas con contador y contenido con fragmento. Click en una etiqueta
  escribe `#etiqueta` sin cerrar el desplegable.
- [ ] Estados vacíos honestos («No hay notas fijadas», pista de búsqueda).
- [ ] Una bóveda grande no congela al escribir (lotes de 10 y debounce 150 ms).

## 3. Headbar

- [ ] `headbar-pomodoro-clock` inicia/pausa; el tiempo y la etiqueta se
  sincronizan con el Panel de productividad (bidireccional).
- [ ] `btn-note-find-open` abre el buscador de la nota.
- [ ] `btn-shortcuts` abre el modal; `btn-close-shortcuts` lo cierra.
- [ ] `btn-concept-map` convierte la nota; `btn-close-concept-map`,
  `btn-concept-map-zoom-in`, `btn-concept-map-zoom-out`,
  `btn-concept-map-reset`, `btn-close-concept-map-node` responden.
- [ ] `btn-split-view` abre/cierra referencias, con `aria-pressed` correcto y
  flecha como único icono.
- [ ] `btn-list-style-toggle` alterna bullets ↔ lista numerada jerárquica
  (1. / 1.1. / 1.1.a.…), con `aria-pressed` y persistencia entre recargas.
- [ ] `btn-open-page-export` despliega el menú; `btn-export-current-text`
  exporta `.txt`; `btn-open-current-with-app` abre con la app del sistema
  (deshabilitado fuera de Desktop).
- [ ] `btn-page-history` abre el historial; `btn-delete-page` pide confirmación
  y elimina (con restauración en memoria si el IPC falla).

## 4. Editor de nota

### Bloques
- [ ] `btn-add-bullet` añade un bullet al final.
- [ ] Enter parte el bloque en el cursor; Shift+Enter inserta salto interno.
- [ ] Tab/Shift+Tab indentan/desindentan; Tab en el último hijo sale a hermano.
- [ ] Backspace al inicio une con el anterior; borrar un bloque vacío no deja
  huérfanos.
- [ ] Colapsar/expandir con el triángulo; un hijo de padre colapsado no existe
  en el DOM.
- [ ] Arrastrar el tirador mueve y anida; soltar sobre otro bullet funciona.
- [ ] Selección múltiple por caja (arrastre vertical) y con Shift/Ctrl+clic;
  `ctx-copy-bullets` copia y el pegado conserva la jerarquía.
- [ ] `btn-note-scroll-top` / `btn-note-scroll-bottom` saltan al extremo.
- [ ] Autoguardado: editar, esperar y recargar - el texto está en disco.

### Menú contextual del bloque (clic derecho)
- [ ] `ctx-text-copy`, `ctx-text-cut`, `ctx-text-delete`, `ctx-text-paste`,
  `ctx-text-paste-plain` operan sobre el texto seleccionado.
- [ ] `ctx-indent`, `ctx-outdent`, `ctx-clear-format`, `ctx-clear-heading`,
  `ctx-clear-color` cambian el bloque.
- [ ] `ctx-text-equation` abre el editor de ecuaciones.
- [ ] `ctx-cloze` envuelve en `==`, `ctx-cloze-individual` envuelve en `{{…}}`
  (una tarjeta por eliminación), `ctx-flashcard` añade `#card`,
  `ctx-remove-flashcard` quita marcadores, `ctx-insert-template` abre el
  selector de plantillas, `ctx-insert-callout` abre el selector de callouts
  (inserta el elegido en el bloque y permite quitarlo) y `ctx-image-occlusion`
  abre el editor de oclusión.

### Formato y comandos
- [ ] Negrita, cursiva, subrayado, resaltado, código en línea, tachado y
  encabezados H1-H6 con sus atajos.
- [ ] Menú `/` con comandos: filtrar, flechas, Enter, Escape y ejecución.
- [ ] Autocompletado `[[` con búsqueda, flechas, Enter y Escape; el enlace
  creado abre la nota.
- [ ] Autocompletado de `{{query …}}` con campos/valores y resultados
  incrementales.
- [ ] Tablas: insertar, navegar celdas, toolbar contextual, añadir/quitar filas
  y columnas.
- [ ] Imágenes: pegar, soltar y `image-file-input`; la ruta se valida antes de
  mostrar; error visible si no carga.
- [ ] Ecuaciones `$…$` y `$$…$$`; el editor gráfico inserta y respeta la
  precedencia de código en línea.
- [ ] Propiedades YAML: botón Propiedades, añadir/editar/quitar filas, tipos
  texto/casilla, sugerencias de valor, guardado al salir del campo.

### Editor de ecuaciones

- [ ] El menú de texto del bloque abre el editor de ecuaciones.
- [ ] Insertar una fracción deja **2 huecos** vacíos (no una fracción con casillas de más).
- [ ] Pulsar el hueco del denominador lo selecciona (no salta a la raíz).
- [ ] Partir el numerador en otra estructura da 2 huecos dentro + 1 fuera = 3, y así con cada anidamiento.
- [ ] Combinar fracción + raíz + superíndice y comprobar que el LaTeX final anida bien (`rac{rac{\square}{\square}}{\sqrt{\square}}`).
- [ ] Insertar la ecuación en la nota y reabrirla para editarla.

### Buscar y reemplazar
- [ ] `note-find-input`: 0/0 sin texto, contador y salto a la coincidencia.
- [ ] `btn-note-find-prev` / `btn-note-find-next` recorren en ambos sentidos.
- [ ] `btn-note-find-close` cierra y devuelve el foco.
- [ ] `note-find-replace-input` + `btn-note-find-replace` reemplaza una y salta;
  `btn-note-find-replace-all` reemplaza todas.
- [ ] `btn-note-find-case` y `btn-note-find-word` alternan mayúsculas y palabra
  completa sin perder el foco.
- [ ] Caracteres especiales, regex no soportada, tildes (se pliegan) y un
  reemplazo que contiene `$` se guardan literalmente.

## 5. Panel de referencias derecho

- [ ] `btn-add-reference-pane` añade ranura (máx. 2); `btn-close-reference-pane`
  cierra todo; `btn-toggle-reference-graph` alterna el grafo con ojo/ojo tachado.
- [ ] El grafo dibuja la vecindad de la nota actual y se refresca al cambiar de nota.
- [ ] Cada ranura: buscador con resultados paginados, × en la misma línea y el
  texto se adapta al ancho.
- [ ] Doble clic en un bloque de la referencia lo edita en el panel (Markdown
  crudo mientras editas, guardado al salir, Enter/Tab/Backspace de árbol).
- [ ] El asa izquierda redimensiona con arrastre y teclado, persiste, y no
  selecciona texto del editor al arrastrar.
- [ ] Por debajo de 960 px el panel se apila **debajo** de la nota y se puede
  recorrer; a 1030 px sigue al lado.

## 6. Flashcards - Repasar

- [ ] `tab-flashcard-review` / `tab-flashcard-explorer` cambian de panel.
- [ ] `flashcard-deck-switcher` cambia el mazo activo.
- [ ] `btn-review-undo` / `btn-review-redo` deshacen/rehacen un repaso y
  restauran FSRS + estadísticas; se deshabilitan sin historial.
- [ ] `btn-flashcards-refresh` sincroniza la bóveda sin reiniciar la sesión.
- [ ] `btn-flashcard-focus` entra/sale del modo focus.
- [ ] `btn-card-font-decrease` / `btn-card-font-increase` cambian el tamaño.
- [ ] `btn-edit-flashcard` abre el editor (u oclusión) de la tarjeta actual.
- [ ] `btn-open-flashcard-settings` / `btn-open-review-settings` abren Ajustes
  en la sección correcta.
- [ ] `btn-show-answer` revela; las calificaciones aparecen y se bloquean
  durante el guardado (`busy`).
- [ ] Calificaciones 1-4 (Otra vez rojo, Difícil ámbar, Bien verde, Fácil azul)
  avanzan, guardan y aceptan teclas del mapeo.
- [ ] Tras calificar, las demás regiones de oclusión del mismo bloque se
  entierran SOLO si queda otra pendiente; con una sola región pendiente, sigue.
  Las tarjetas básicas/cloze de bullets distintos de la misma nota NO se
  entierran.
- [ ] Cola: nuevas, repasos y pasos intradía/interday en orden; reentrar en la
  vista conserva la tarjeta actual.
- [ ] Los 3 tipos (básica, cloze, oclusión) se responden y califican; la
  oclusión agrupada comparte programación.
- [ ] Una tarjeta suspendida no entra en la cola; una sanguijuela sí, marcada.
- [ ] Al terminar: mensaje de completado y «Reiniciar Sesión» repone la cola.

## 7. Flashcards - Listado

- [ ] Tabla de una fila por tarjeta con 7 columnas; la cabecera ordena al
  hacer clic con indicador ↑/↓.
- [ ] Anchos de columna por arrastre y por teclado, persistidos.
- [ ] `flashcard-explorer-search` filtra al escribir.
- [ ] `flashcard-explorer-filters-toggle` abre el árbol de filtros: grupos
  AND/OR, estado (nueva, aprendizaje, joven, madura, suspendida), suspensión,
  sanguijuela y vencimiento; añadir/quitar filtros y grupos persiste.
- [ ] `flashcard-explorer-prev` / `flashcard-explorer-next` paginan.
- [ ] Clic izquierdo selecciona; Ctrl/Cmd alterna; Shift hace rango.
- [ ] Clic derecho abre el menú contextual tokenizado: Ver nota, Ver flashcards
  en su nota, Editar tarjeta/oclusión, Suspender/Reactivar, Eliminar.
- [ ] Con varias seleccionadas: Suspender, Reactivar y Eliminar (los no
  aplicables deshabilitados).
- [ ] Suspender saca de la cola al instante (2 → 1) y reactivar la repone.
- [ ] Una tarjeta de imagen muestra «Imagen» y Editar abre el editor de oclusión.
- [ ] Los estados se ven en el chip de Estado y la sanguijuela en su icono
  compacto, sin teñir toda la fila.

## 8. Tareas (Kanban)

- [ ] Columnas Por hacer / En progreso / Completadas con su color y contador.
- [ ] Añadir tarea en cada columna crea el bullet con el prefijo correcto.
- [ ] Arrastrar tarjetas entre columnas actualiza el prefijo y guarda.
- [ ] `kanban-hide-completed` oculta/muestra completadas.
- [ ] `kanban-clean-7d` / `kanban-clean-30d` borran completadas antiguas.
- [ ] `kanban-todo-prev`, `kanban-todo-next`, `kanban-doing-prev`,
  `kanban-doing-next`, `kanban-done-prev`, `kanban-done-next`
  paginan cada columna.
- [ ] Tarjetas: abrir nota de origen, fecha de vencimiento editable, duración
  de en curso.

## 9. Diarios

- [ ] Calendario del mes actual; `journal-calendar` navega meses y días.
- [ ] Día con diario: abre/crea la nota del día; día futuro deshabilitado.
- [ ] Lista de diarios existentes con contador de bullets junto al nombre.
- [ ] Carrusel «Por página» (10/20/50) con flechas y valor único.
- [ ] Paginación ‹ Página n/m › con botones deshabilitados en extremos.

## 10. Páginas

- [ ] `all-pages-new-note-button` crea nota.
- [ ] `all-pages-columns-button` muestra/oculta columnas.
- [ ] `all-pages-property-filter-button` abre el constructor de filtros
  (grupos AND/OR, propiedades, vistas guardadas).
- [ ] `all-pages-selection-button` y `all-pages-select-all` seleccionan filas;
  acciones por lotes (añadir propiedad, exportar, borrar) funcionan;
  `all-pages-export-selection` combina las notas seleccionadas en un único .txt.
- [ ] El menú contextual de una fila convierte la nota en plantilla (se mueve a
  `templates/` y la fila muestra «P»), edita su colección o la devuelve a notas;
  con menos de 100 seleccionadas, exportar abre el diálogo de orden por arrastre.
- [ ] `all-pages-search` filtra por título, propiedades y valores.
- [ ] `all-pages-view-switcher` cambia de vista guardada.
- [ ] `all-pages-add-column` añade columna de propiedad.
- [ ] `all-pages-prev` / `all-pages-next` paginan.
- [ ] Cabeceras ordenan, se redimensionan y se reordenan por arrastre.
- [ ] Clic derecho en una fila ofrece las acciones de página.
- [ ] Una bóveda grande mantiene la lista virtualizada y fluida.

## 11. Grafo

- [ ] Pan, zoom, arrastrar nodos y recentrar.
- [ ] Clic en nodo abre la vista previa; `graph-preview-open` abre la nota y
  `graph-preview-close` la cierra.
- [ ] `btn-toggle-graph-settings` abre el panel; `btn-close-graph-settings` lo cierra.
- [ ] `btn-graph-show-all` vuelve al grafo completo tras filtrar vecindad.
- [ ] `graph-rule-name` + `graph-rule-color` + `btn-add-graph-color-rule`
  colorean por nombre; reglas más específicas ganan.
- [ ] Sliders `graph-repulsion`, `graph-link-strength`, `graph-link-distance`,
  `graph-center-strength`, `graph-collision-strength`, `graph-velocity-decay`,
  `graph-node-base`, `graph-node-connections`, `graph-node-max`,
  `graph-link-width`, `graph-link-highlight-width`, `graph-label-zoom`
  cambian la física/estilo y persisten.
- [ ] `btn-reset-graph-settings` restaura los valores.
- [ ] El grafo no cuelga con muchas notas ni con etiquetas largas.

## 12. Bibliografía

- [ ] «Añadir recurso» desde cabecera y estado vacío abre el formulario;
  guardar/cancelar.
- [ ] Buscar en la biblioteca filtra al escribir.
- [ ] Pestañas de tipo (Todos, Libro, Vídeo, Artículo, Página web) filtran.
- [ ] Filtro «Todos los estados» funciona.
- [ ] Abrir un recurso muestra detalle, campos editables, portada y adjuntos.
- [ ] Editar, borrar y confirmar; los cambios persisten al recargar.

## 13. Documentos (PDF)

- [ ] `pdf-import` enlaza un PDF desde disco; aparece en la lista.
- [ ] `pdf-retention` / `pdf-current-retention` eligen conservación.
- [ ] `pdf-prev` / `pdf-next` cambian de página y actualizan el indicador.
- [ ] `pdf-fit` ajusta al ancho; `pdf-toggle-text` activa la capa de texto.
- [ ] Seleccionar texto: `pdf-copy-selection` copia, `pdf-clear-selection`
  limpia y `pdf-insert-selection` lo inserta en la nota.
- [ ] `pdf-capture` captura una zona; `pdf-insert-capture` la inserta;
  `pdf-cancel-capture` cancela.
- [ ] `pdf-insert-occlusion` crea una oclusión desde el PDF.
- [ ] `pdf-toggle-editor` abre el editor lateral y respeta el ancho.
- [ ] Enlaces de documento rotos muestran error y no rompen la vista.
- [ ] Zoom alto y PDF grande no congelan la interfaz.

## 14. Panel de productividad

- [ ] `btn-productivity-stats` abre Ajustes › Enfoque › Estadísticas.
- [ ] `btn-open-pomodoro-settings` abre Ajustes › Enfoque › Pomodoro.
- [ ] `btn-pomodoro-toggle`, `btn-pomodoro-reset`, `btn-pomodoro-skip`,
  `btn-pomodoro-focus`, `btn-pomodoro-short-break`,
  `btn-pomodoro-long-break` operan el reloj y reflejan la fase.
- [ ] `btn-open-flashcard-heatmap-settings` abre los ajustes del quipu.
- [ ] El reloj no muestra horas (`00:`) salvo fases de ≥ 1 h; la etiqueta de
  descanso sale completa.
- [ ] El estado se comparte con la headbar y con Mobile; un dispositivo bloquea
  el heartbeat del otro sin pisarse.

## 15. Ajustes (7 pestañas)

- [ ] `btn-close-settings` cierra; Escape también.
- [ ] **Apariencia**: `page-width-slider` (ancho), `interface-language`
  (5 idiomas), `btn-theme-switch` (claro/oscuro), `system-font-select` +
  `btn-reset-typography` (tipografía) y muestras de acento.
- [ ] **Flashcards › General**: `flashcard-active-deck`, `btn-flashcard-deck-new`,
  `btn-flashcard-deck-edit-active`, `btn-flashcard-deck-delete-active`,
  `flashcard-deck-name`, `flashcard-deck-activate-on-save`,
  `flashcard-pages-search`, `flashcard-pages-sort`,
  `btn-flashcard-pages-select-all`, `btn-flashcard-pages-select-none`,
  `btn-flashcard-pages-save`, `btn-flashcard-deck-cancel`,
  `flashcard-pages-prev`, `flashcard-pages-next`.
- [ ] **Flashcards › Repaso**: `flashcard-review-order`,
  `flashcard-fsrs-deck-select`, `flashcard-fsrs-retention`, `btn-simulate-load`,
  `flashcard-fsrs-maximum-interval`, `flashcard-fsrs-learning-steps`,
  `flashcard-fsrs-relearning-steps`, `flashcard-limit-new`,
  `flashcard-limit-reviews`, `flashcard-leech-threshold`,
  `flashcard-leech-action`, `flashcard-page-scope` +
  `flashcard-page-scope-search` + `flashcard-page-scope-prev` +
  `flashcard-page-scope-next`,
  `flashcard-fsrs-weights`, `btn-flashcard-fsrs-save`,
  `btn-flashcard-fsrs-defaults`, `flashcard-recalc-action`,
  `flashcard-recalc-anchor`, `btn-flashcard-recalc`,
  `flashcard-heatmap-year-setting`, `gamepad-enabled-checkbox`,
  `gamepad-controller-type`, `btn-gamepad-detect`, `gamepad-btn-again`,
  `gamepad-btn-hard`, `gamepad-btn-good`, `gamepad-btn-easy`,
  `gamepad-btn-show-answer`, `gamepad-btn-focus-mode`,
  `gamepad-btn-undo-review`, `gamepad-btn-redo-review`,
  `flashcard-key-again`, `flashcard-key-hard`, `flashcard-key-good`,
  `flashcard-key-easy`.
- [ ] **Enfoque › Pomodoro**: `pomodoro-focus-duration`, `pomodoro-break-duration`,
  `pomodoro-long-break-duration`, `pomodoro-sessions-before-long-break`,
  `pomodoro-count-up`, `pomodoro-focus-save-mode`, `pomodoro-show-headbar`,
  `pomodoro-sound`, `pomodoro-glow`.
- [ ] **Enfoque › Estadísticas**: `stats-year-prev`, `stats-year-next`; los
  contadores, barras y quipu se actualizan por año.
- [ ] **Guardado**: `btn-open-snapshot-history` abre el historial de la nota.
- [ ] **Atajos**: cada atajo se puede reasignar y restaurar; una tecla repetida
  avisa.
- [ ] **Avanzado**: `btn-check-updates`, `btn-install-update`, `update-notes-wrap`,
  `btn-usage-docs`, `btn-clear-flashcard-stats`, `btn-clear-review-log`,
  `btn-clear-focus-log`, `fsrs-clear-target` + `fsrs-clear-search` +
  `fsrs-clear-prev` + `fsrs-clear-next` + `btn-clear-fsrs-properties`,
  `flashcard-clear-target` + `flashcard-clear-search` +
  `flashcard-clear-prev` + `flashcard-clear-next` + `btn-clear-all-flashcards`,
  `btn-clear-bullet-properties`, `btn-clean-unused-attachments`,
  `btn-clear-cache`, `btn-purge-obsolete-paths`, `btn-delete-all-snapshots`,
  `btn-detect-progress-corruption`,
  `btn-repair-progress-corruption`, `btn-reload-app`, `btn-trash-refresh`,
  `btn-trash-empty`, `trash-list`, `trash-status`.
- [ ] **Papelera**: borrar una nota la deja en `trash-list` (datos de la app);
  `trash-search` filtra por título/ruta y `trash-prev`/`trash-next` mueven la
  ventana (`trash-page-info`); restaurar la devuelve a su ruta (o con sufijo si
  el nombre está ocupado) y «Borrar definitivamente»/«Vaciar papelera» piden
  confirmación. Tras restaurar, recargar o volver a enfocar la app para verla en
  la bóveda.
- [ ] **Acerca de**: versión, creador y licencia correctos.
- [ ] Las acciones de mantenimiento piden confirmación y dejan mensaje de
  resultado; las destructivas se prueban con copia de seguridad.

## 16. Diálogos y modales

- [ ] `app-dialog-input`, `app-dialog-scope`, `app-dialog-cancel`,
  `app-dialog-accept` en un diálogo con campo y otro con ámbito.
- [ ] Editor de tarjeta: `card-editor-question`, `card-editor-text`,
  `btn-open-card-in-note`, `btn-cancel-card-editor`, `btn-save-card-editor`,
  `btn-close-card-editor`; guardar actualiza la tarjeta, cancelar no escribe y
  `btn-open-card-in-note` abre la nota y enfoca el bloque.
- [ ] Oclusión de imagen: `btn-close-image-occlusion`,
  `image-occlusion-tool-select`, `image-occlusion-tool-draw`,
  `image-occlusion-shape`, `image-occlusion-color`, `image-occlusion-mode`,
  `image-occlusion-group`, `image-occlusion-ungroup`,
  `image-occlusion-hint`, `image-occlusion-scale-down`,
  `image-occlusion-scale-up`, `image-occlusion-rotate-left`,
  `image-occlusion-rotate-right`, `image-occlusion-align-left`,
  `image-occlusion-align-center`, `image-occlusion-align-right`,
  `image-occlusion-align-top`, `image-occlusion-align-middle`,
  `image-occlusion-align-bottom`, `image-occlusion-distribute-horizontal`,
  `image-occlusion-distribute-vertical`,
  `image-occlusion-finish-polygon`, `btn-cancel-image-occlusion`,
  `btn-save-image-occlusion`. Guardar persiste regiones válidas; cancelar no.
- [ ] Historial: `btn-close-history`, `btn-snapshot-toggle`,
  `snapshot-duration-days`, `snapshot-interval-hours`,
  `snapshot-limit-enabled`, `snapshot-max-per-day`, `btn-restore-version`;
  restaurar pide confirmación y recupera el contenido.

## 17. Atajos, accesibilidad e idiomas

- [ ] Cada atajo del modal `btn-shortcuts` hace lo que dice (incluye Ctrl+K,
  Ctrl+F, Ctrl+B, Ctrl+Z/Y de repaso, 1-4 en la tarjeta, Espacio para revelar).
- [ ] Todo control es alcanzable con Tab, tiene foco visible y Enter/Espacio lo
  activa. Los menús se cierran con Escape.
- [ ] `interface-language` cambia a es/en/zh/ko/hi y ninguna pantalla principal
  queda en español (salvo datos del usuario).
- [ ] La semilla de una bóveda nueva aparece en el idioma elegido.

## Nuevas funciones (2026-12-23)

- [ ] **Páginas** (antes «Todas las páginas»): el título y la navegación dicen
  «Páginas»; la tabla solo lista notas de `pages/` (sin diarios ni bibliografía)
  y el contador coincide.
- [ ] **Filtros con propiedades inmutables**: el selector ofrece Título, Ruta,
  Creación, Actualización y Etiquetas; el operador «Coincide con (regex)» filtra
  por título (patrón inválido no rompe la tabla).
- [ ] **Vistas de filtros**: crear una vista con un filtro; editarla muestra
  «Cambios sin guardar»; «Guardar cambios» actualiza la misma vista (sin
  duplicados) y conserva el nombre precargado.
- [ ] **Menú de texto**: «Indentación» agrupa Aumentar/Disminuir sangría e
  «Insertar» agrupa ecuación, plantilla y callout.
- [ ] **Callouts**: insertar desde el submenú o con `Alt+K`; crear uno nuevo con
  nombre/icono/color; el bloque se pinta como caja tintada (sin borde lateral)
  con icono y título; borrar un callout creado y «Quitar callout» del bloque.
- [ ] **Diarios › Hábitos**: alta por propiedad YAML, tarjeta con estadísticas y
  selector de gráfico (línea, área, barras, apiladas, calendario, pastel,
  medidor), rango de fechas y borrado; con datos y sin ellos.
- [ ] **Diarios › Plantilla**: el botón abre/crea una nota `Plantilla diaria`
  marcada `daily-template: true`; un diario nuevo clona sus bullets y añade los
  hábitos activos como propiedades vacías.
- [ ] **Panel de referencias**: pestañas Grafo + R1…Rn (G con más de 2 R), solo
  la activa montada, activa persistente, añadir/quitar/editar notas y scroll de
  la nota principal con el panel abierto.
- [ ] **Editor de tarjeta**: botones PNB sin borde, × sin fondo en reposo,
  «Ir al bloque en la nota» arriba, sin botones de indentación por fila y
  minieditor con altura ajustada al contenido.
- [ ] **Papelera**: borrar una nota la deja en Mantenimiento › Papelera;
  restaurar la devuelve; «Borrar definitivamente» y «Vaciar papelera» piden
  confirmación.
- [ ] **Teclas de calificación**: tras reiniciar, los desplegables muestran las
  teclas guardadas (no la flecha vacía).
