# SinNotas — guía técnica y estado

**Versión:** 0.8.3 · **Fecha:** 2026-12-17

SinNotas es una aplicación local de notas tipo outliner jerárquico. Las páginas
se guardan como Markdown dentro de una bóveda (vault). Tiene una aplicación de
escritorio completa y una APK Android centrada en el repaso de flashcards.

## Cambios en 0.8.0

- **Release v0.8.0:** versión alineada en `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `snapcraft.yaml`, Flatpak metainfo, `USER_AGENT`, README/README.es, `CONTRIBUTING.md`, `docs/SinNotas.md`, `CHANGELOG.md` y `Estructure`.
- **Listado de tarjetas:** tabla de una fila por tarjeta con columnas redimensionables, orden por cabecera, filtros AND/OR por estado (nueva, aprendizaje, joven, madura, suspendida), sanguijuela y vencimiento, menú contextual, selección múltiple y suspensión por tarjeta.
- **Cinco idiomas:** coreano e hindi además de español, inglés y chino, con la bóveda semilla localizada.
- **Buscador de la nota:** reemplazo de una o todas las coincidencias, mayúsculas y palabra completa.
- **Datos fuera de la bóveda:** el ring de deshacer/rehacer y la caché de metadatos viven en datos de la app, con migración única.
- **Protocolos:** PNB (controles sin borde/sombra) y protocolo E2E como skills de diseño y pruebas.
- **Pomodoro:** reloj sin horas innecesarias y nombres completos de los descansos; un estado corrupto ya no bloquea el temporizador.

## Cambios en 0.7.6

- **Release v0.7.6:** versión alineada en `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `snapcraft.yaml`, Flatpak metainfo, `USER_AGENT`, README/README.es, `CONTRIBUTING.md`, `docs/SinNotas.md`, `CHANGELOG.md` y `Estructure`.
- **Contadores de Flashcards (Tauri):** la ventana del índice hidrata las notas secas del arranque metadata-only antes de escanear. Antes el contador alternaba (2→1→2) y tras sincronizar la bóveda quedaba en 0. Si una nota sigue seca se usa el escaneo completo con hidratación por lotes.
- **Placeholder de carga:** «Preparando flashcards… %» se repinta al asentarse el escaneo (también si se cancela), en vez de quedarse pegado hasta cambiar de sección.
- **Ajustes › Repaso:** `renderFlashcardPagesFilter()` respeta `scanVault` y la segunda pasada no reescanea (antes se recursaba hasta desbordar la pila y cerrar el diálogo). Las acciones de mazos capturan sus rechazos y un archivo de mazos ilegible se omite en vez de tumbar la colección.
- **Selector «Orden de repaso»:** el menú abre resaltando la opción seleccionada; el orden ya se aplicaba a la cola.

## Cambios en 0.7.5

- **Release v0.7.5:** versión alineada en `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `snapcraft.yaml`, Flatpak metainfo, `USER_AGENT`, README/README.es, `CONTRIBUTING.md`, `docs/SinNotas.md`, `CHANGELOG.md` y `Estructure`.
- **`active_root()` en SAF:** devuelve un error explícito en vez de `Ok("")`; ningún comando puede resolver rutas contra el directorio actual en Android. En SAF se usa `active_storage()`.
- **Limpieza:** se quitaron los `active_root()` muertos de `read_pages_cached` y `graph_links`; `pdf_import` responde en Android con su mensaje propio antes de tocar la raíz.
- **Revisiones legacy:** `migrateLegacyRevisions()` se salta en bóvedas SAF y conserva el `localStorage` (Mobile no muestra historial de páginas); sin errores por nota ni reintentos en cada arranque.

## Cambios en 0.7.4

- **Release v0.7.4:** versión alineada en `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `snapcraft.yaml`, Flatpak metainfo, `USER_AGENT`, README/README.es, `CONTRIBUTING.md`, `docs/SinNotas.md`, `CHANGELOG.md` y `Estructure`.
- **Mazos por archivo:** `.sinnotas/flashcards/decks.<id>.json` con el mazo y su lápida `deletedAt`; el legacy `decks.json` queda de solo lectura y se fusiona al leer por id/`updatedAt`, incluidas copias de conflicto. En Android se lista y escribe por `active_storage()` (SAF).
- **Índice de tarjetas:** lock de escritura, límite de deserialización, reconstrucción completa si el binario es ilegible, recuperación de lock envenenado y guarda de topes; un `.bin` corrupto ya no bloquea Ajustes ni deja el índice incompleto.
- **Conteos de mazos:** los escaneos filtrados conservan los conteos de otras notas y podan las notas borradas; sin saltos a 0.
- **Splash por superficie:** `SurfaceSplash` en Ajustes y Flashcards solo si la carga supera 150 ms; distinto del splash de arranque.
- **Archivos internos como datos:** ids y fechas estrictos en el ring, nombres/títulos de mazos acotados; sin ejecución de contenido de archivos.

## Cambios en 0.7.3

- **Release v0.7.3:** versión alineada en `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `snapcraft.yaml`, Flatpak metainfo, `USER_AGENT`, README/README.es, `CONTRIBUTING.md`, `docs/SinNotas.md`, `CHANGELOG.md` y `Estructure`.
- **Arrastre en Windows (Desktop):** `dragDropEnabled: false` en la ventana Tauri para que WebView2 use el HTML5 drag & drop; el manejador nativo bloqueaba arrastrar bullets, tarjetas Kanban y columnas de tabla en todas las builds de Windows (EXE/MSIX). Las imágenes soltadas se importan por el `drop` HTML5 (`dataTransfer.files` → `save_image`) y el WebView ya no navega al archivo.
- **Ajustes › Repaso:** retirado «Estilo del heatmap» (Color de acento / Clásico verde); el quipu usa siempre el acento y solo queda «Mostrar desde».
- **Mobile:** menú Inicio como lista de navegación plana (filas de 50 px, icono con el tono de sección, acento en Ajustes); las 10 entradas caben sin scroll en 670 px.

## Cambios en 0.7.2

- **Release v0.7.2:** versión alineada en `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `snapcraft.yaml`, Flatpak metainfo, `USER_AGENT`, README/README.es, `CONTRIBUTING.md`, `docs/SinNotas.md`, `CHANGELOG.md`, `Estructure` y el chequeo de `release.yml`.
- **Android SAF (C1–C8):** MIME correcto para progreso `.txt`, `delete_page`/`rename_page` delegados a `active_storage()`, `deletePage` con rollback, sincronización que no recarga con escrituras pendientes, purga legacy restringida a cuatro archivos, parche `androidx.documentfile`, «Mostrar respuesta» no pierde taps, Android 13+ revisado.
- **Pomodoro:** `pomodoro-state.txt` sigue siendo estado actual de una línea; las estadísticas de foco son mensuales `.sinnotas/progress/focus/AAAA/MM.txt`.

## Cambios en 0.7.1

- **Pomodoro · guardado de foco:** preferencia `sinnotas-pomodoro-focus-save-mode` (`on-complete` por defecto / `continuous` heredado) con control en Ajustes › Enfoque › Pomodoro y en el Pomodoro de Mobile; en `on-complete`, pausa/salto/reset no escriben y completar registra segundos + sesión una vez, atribuidos al instante de terminación; `FocusCommitTracker` compartido; contrato mensual intacto.
- **Correcciones:** `SEED_IMAGE_URL`/`installSeedImage` sin 404 del asset semilla en Desktop/Tauri; nota semilla con nueve vistas; estados del lector PDF traducidos es/en/zh.
- **Release v0.7.1:** versión alineada en package.json, package-lock.json, tauri.conf.json, Cargo.toml, Cargo.lock, snapcraft.yaml y `USER_AGENT`; docs/guías y skill estructure actualizados.

## Cambios en 0.6.3

- **Flashcards / FSRS-7 due-time:** recolector `appendDueCards` con rechequeo `setTimeout`, `scheduleFlashcardDueRecheck` / `scheduleDueRecheck`, `dueAtHint`, `learn-ahead`, `Otra vez` +1 min, sin duplicar pendiente, sin reordenar cola, sin consecutiva si hay alternativa, `appendDueCards max1 por id`, no append durante sync/persist/history, scheduling tras `savePage` + `reviewProgress.record`, `Today` separado, contadores pending/unique/new-learning-review.
- **Sincronizar:** sync + clear recheck + `resetReviewQueue` + `applyPageFilter` / `applySnapshot`, `pendingReviewSave` await, `sessionRevision`, `flashcardScanSeq` / `mobileScanSeq`, `FlashcardLoader.cancel`, **no reinicia FSRS** ni `due-date`, `last-reviewed`, `interval-days`, `card-s`, `card-d`, diario; `historyActionInFlight`, `busy`, `diskSyncInFlight`, `vaultSyncInFlight`, `learningMode` seguros.
- **Desktop + Mobile:** paridad `applySnapshot`, `applyScheduleSnapshot`, rollback `reviewProgress`, `applyScheduleSnapshot`, `commitUndo` / `commitRedo`, `pendingReviewSave`, `historyActionInFlight`, `renderCardProgress` pending sin `reviewCards.length`, `#flashcard-explorer-pagination`.
- **Chasqui:** `app_data_dir()/repetition/<huella>/cards-index.bin`, `query_repetition_cards`, `queryFlashcardIds`, `INDEX_WINDOW_LIMIT=200`, `FlashcardLoader`, `scanPages` fallback, invalidación sync, sin schema ni deshabilitar.
- **UI / i18n:** correcciones visuales, `Todas las páginas`, `hidden`, bordes acento, tablas `{{query}}`, celdas YAML blancas, sin caja edición, `block-row.has-table`, `flashcard-table-item`, `graph-preview`, traducciones es/en/zh.
- **Referencias / licencias:** anonimizadas referencias no licenciales a apps externas; conservadas atribuciones open source (`ts-fsrs`, `@open-spaced-repetition/srs-kit`, `fsrs-rs`, `DOMPurify`, `KaTeX`, etc.) en `THIRD_PARTY_LICENSES.md`.
- **CodeQL / CI:** verificación local `npx tsc --noEmit`, `npm test`, `npm run build`, `cargo test --locked`, `cargo clippy`, `cargo audit`, `git diff --check`, `node scripts/check-doc-drift.mjs`; CodeQL JS/TS no confirma XSS/SSRF en los hallazgos revisados; Rust CodeQL sin resultados.

## Cambios en 0.6.2

- **CI:** corregidos los dos `needless_borrow` de `collect_backlinks` que hacían
  fallar `cargo clippy --locked -- -D warnings`.
- **Toolchain:** `ci.yml` fija `dtolnay/rust-toolchain` a la revisión que instala
  Rust 1.100.0, para que un clippy futuro no rompa el pipeline sin cambios en el repo.
- **Diálogos:** el selector de ámbito del borrado de logs ya no aparece en otras
  confirmaciones (p. ej. «Abrir Repaso»). El botón del `<select>` migrado replica
  ahora el atributo `hidden` y CSS impone `[hidden] { display:none }` de forma global.
- **Mantenimiento:** formato Rust limpio (`cargo fmt --check`) e índice técnico
  (`Estructure.md`) con las líneas y versiones actualizadas.

## Cambios en 0.6.1

- **Diarios fragmentados:** repasos y minutos de enfoque se guardan en
  `.sinnotas/progress/{reviews,focus}/YYYY-MM.json` con índice de meses; el
  arranque lee solo la ventana reciente y el historico antiguo se consulta por año.
- **Estadísticas:** tarjetas KPI y gráficas de barras por día/mes/franja horaria,
  con flechas ‹/› para cambiar de año y cálculo bajo demanda.
- **Borrado por ámbito:** los dos botones que borran logs preguntan si se borran
  todos los años, solo los anteriores o solo el año actual. El tope web es 4 MB.
- **Pomodoro y editor:** aro de cuentas más fino, glow configurable, editor de
  tarjeta y contexto del bullet pulidos.
- **Acerca de:** pestaña con versión (de `package.json`), propósito, creador y MIT.
- **Escala:** consultas `{{query}}` limitadas, retroenlaces e historial de
  snapshots paginados, árbol de mazos en una pasada y escrituras del diario por deltas.

## Cambios en 0.6.0

- **Flashcards:** cabecera, tarjeta y explorador comparten una sola superficie,
  con el contador centrado, separador entre filas y pestañas/controles
  responsive con `@container` sobre el ancho real del contenido.
- **Explorador:** tarjetas con fuente menor y contenido limitado a dos líneas,
  cloze revelada en color de acento y botón ↗ («Ir al bloque en la nota») que
  abre la nota y enfoca el bullet correspondiente.
- **Atajos del editor:** `Alt+R`/`Alt+T` actúan sobre el bullet enfocado cuando
  no hay selección; `Tab`/`Shift+Tab` funcionan aunque GTK entregue
  `ISO_Left_Tab`, y los atajos reasignados a teclas de puntuación usan
  `event.code`.
- **Contexto del bullet padre:** Markdown renderizado y saneado (wikilinks,
  negritas, código) con el mismo color que el resto de la tarjeta, también en
  el modo review.
- **Cierre de calidad:** auditoría de ciberseguridad, regla estática que exige
  `innerHTML` saneado, guías ES/EN y skills actualizados.

## Cambios en 0.5.10

- **Contratos y normalización:** adaptador tipado para `invoke` en `src/tauri/commands.ts`
  (bóveda, progreso y mazos), `normalizePage()` como único ingress de `PageData` y
  guards de epoch para descartar mutaciones asíncronas obsoletas. Se corrigió un
  contrato roto real: Rust serializa `Backlink` en `source_page` y `vault.ts`
  leía `sourcePage`.
- **Arranque y repaso:** decisiones puras extraídas a `boot-invariants.ts` para
  evitar la nota vacía hasta pulsar «+»; confirmación antes de entrar en Repaso
  desde escritorio.
- **Interfaz:** matriz de claro/oscuro verificada, píldora del Pomodoro con
  fondo transparente, quipu con nudos rectangulares centrados y cordel
  segmentado; grafo centrado en el canvas con bóvedas pequeñas sin romper el
  zoom/pan del usuario.
- **Seguridad:** los redirects del actualizador Android se validan contra el
  scope HTTP; escritura atómica con `create_new`; cotas de bytes en lecturas IPC
  de imágenes y notas; copiado de texto del PDF por el portapapeles nativo.
- **i18n:** textos visibles de diarios, todas las páginas y avisos de flashcards
  envueltos en `translate()`, con test de cobertura es/en/zh.

## Cambios en 0.5.9

- Omnibar: el desplegable usa el ancho disponible en pantallas horizontales y
  todo el ancho en verticales; los fragmentos se muestran en varias líneas con
  Markdown saneado, resaltado dentro de la negrita y botón «Ver bloque completo».
- Los resultados (títulos y contenido) se pintan en tandas de 10 con «Mostrar
  más», sin montar un nodo por nota de golpe; se conserva el foco del teclado.
- Sidebar: se quita el botón «Ver todas las notas» (la vista sigue en el mosaico
  de navegación), el límite de recientes sube a 20, se elimina el encabezado
  duplicado y el menú contextual de nota pasa a ser solo texto.
- «Copiar enlace [[]]» usa el portapapeles nativo de Tauri con permiso acotado,
  respaldo en web y aviso de éxito/error. Las notas fijadas mantienen el color
  del texto de las recientes.
- Arranque: la bóveda vacía (`[]` en web o carpeta vacía en Tauri) vuelve a
  tener una nota activa (`VaultStore.ensureNonEmpty`), con pruebas de regresión.
- README en inglés y español (`README.md` / `README.es.md`); skills e índice
  técnico actualizados con los nuevos símbolos y patrones.

## Cambios en 0.5.8

- Refactorización Fase 14: `desktop.ts` y `lib.rs` se dividen en módulos
  (`views/`, `ui/`, `settings/`, `review/` y `src-tauri/src/snapshots.rs` y
  `content_search.rs`) sin cambiar el comportamiento. Los comandos Tauri
  conservan sus nombres y las 51 rutas del `generate_handler!`.
- Pruebas de regresión de las referencias entre módulos y corrección del flag
  de sincronización del panel de ajustes del grafo.
- Diarios: paginación con el padding compacto que ya tenía la de Tareas.
- Oclusión de imagen: la imagen grande aprovecha el ancho de la tarjeta tanto
  en Flashcards como en la vista Review; las imágenes pequeñas conservan su
  tamaño. Ya no aparece una línea de acento vacía al revelar la respuesta.
- Botón de repaso renombrado a «Focus» y traducido al inglés y al chino.
- Traducciones: 139 textos del panel de repaso, mazos y ajustes añadidos a los
  diccionarios inglés y chino, con una prueba que impide nuevos textos sin
  traducir.
- README: se elimina el badge de release duplicado y se conserva el de versión.

## Cambios en 0.5.7

- El grafo del panel de referencias se actualiza al cambiar de nota, sin cerrar
  y volver a abrir el panel.
- «Editar tarjeta» en el repaso: básica con dos campos, cloze con minieditor del
  bullet y sus hijos (indentación incluida) y oclusión con editor responsive;
  disponible también en la superficie de repaso/APK.
- Escritura y SAF: imágenes de oclusión legibles con bóveda SAF en Android,
  diario de repasos serializado y JSON corrupto detectado, permiso persistente
  no fatal y scope del asset protocol revocado al cambiar de bóveda.
- Android: herramientas de la nota debajo del título en pantallas angostas y
  botón de colapsar la sidebar sin recorte.
- Panel de referencias: botón para ver las notas 1/2 completas, con scroll de la
  sección en vez de un visor interior truncado.
- Notas semilla actualizadas: cloze con resaltado `==...==` y contenido actual.
- Grafo: halo del color de acento en vez de un anillo que tapaba la etiqueta;
  backlinks con LaTeX y wikilinks sin corchetes.
- Kanban: paginador `< x/X >`, iconos SVG que siguen el acento, borrado de
  completadas de los últimos 7/30 días y espaciado uniforme entre tarjetas.
- Mantenimiento: lógica compartida entre escritorio y APK, tests de cableado DOM
  y CSS de iconos unificado.

## Stack y estructura

- **Escritorio:** Tauri v2.
- **Backend y acceso a archivos:** Rust.
- **Interfaz:** TypeScript, HTML y CSS nativos; Vite para desarrollo y empaquetado.
- **Sin React ni Tailwind.**

Rutas principales:

| Ruta | Contenido |
| --- | --- |
| `src/desktop.ts` | Aplicación de escritorio, editor, ajustes, repaso y vistas. |
| `src/mobile/review-app.ts` | APK Android: repaso, edición de la tarjeta activa, ajustes y actualizador. |
| `src/editor/` | Modelo de bloques, parser Markdown, FSRS, oclusiones, historial y seguridad de URLs. |
| `src/views/` | Flashcards, grafo, kanban, listas virtuales y componentes de vista. |
| `src/store/` | Vault, búsqueda, progreso de repaso, selección de barra lateral y caché. |
| `src/services/` | Actualizador, utilidades de release y comprobaciones de integridad. |
| `src-tauri/src/` | Comandos Rust, sistema de archivos, caché, SAF y watcher. |
| `.github/workflows/` | CI, APK firmada y publicación de releases. |

Dentro de la bóveda, la app gestiona los datos en `.sinnotas/`:
- **Progreso de repasos**: las tarjetas y su programación FSRS viven en el
  Markdown de cada nota. Los contadores anónimos se guardan en
  `.sinnotas/progress/reviews/AAAA/MM.txt`; el historial acotado de
  deshacer/rehacer es caché local del dispositivo (app data o `localStorage`
  v2), no viaja con la bóveda. No contienen identidad de tarjeta y no
  sustituyen al Markdown.
- **Snapshots**: viven en `.sinnotas/chronos/`.
- **Registro de documentos enlazados**: en `.sinnotas/documents/links.json`.
- Las carpetas antiguas `chronos/` y `progress/` se migran automáticamente
  al cargar la bóveda. La primera vez se purgan los bloques
  `SINNOTAS-REVIEW-LOG` y los JSON legacy de repasos: no se migran, no se
  respaldan y no se leen para estadísticas.

## Funcionalidad esencial

- Editor outliner con bullets jerárquicos, arrastre, selección múltiple, atajos,
  deshacer/rehacer y snapshots.
- Búsqueda dentro de la nota abierta con `Ctrl/Cmd+F`: resalta coincidencias,
  muestra el contador y permite saltar con `Enter`, `Shift+Enter` o las flechas.
- En notas más altas que el área visible aparecen botones flotantes para volver
  al inicio o saltar al final; se ocultan en notas cortas y respetan el scroll
  real del editor normal o dividido.
- Los bullets de una misma jerarquía conservan la alineación aunque tengan
  propiedades; el indicador de propiedades usa el espacio del handle sin
  desplazar el bullet.
- Markdown con negritas, cursivas, subrayado, resaltado, wikilinks, etiquetas,
  tablas, imágenes y tarjetas Cloze.
- Flashcards básicas, Cloze y de oclusión de imagen con FSRS-7. Las oclusiones
  admiten dos modos: **«Ocultar uno, pedir uno»** (solo se oculta la región
  preguntada y se revela al responder) y **«Ocultar todos, pedir uno»** (se
  ocultan todas y al responder solo se revela la región preguntada, dejando
  ocultas las demás); las regiones se pueden **agrupar** (`cId`) para
  preguntarse juntas. El vencimiento se evalúa con precisión de minutos (no
  por día): una tarjeta programada dentro de 2 o 5 minutos no aparece hasta
  ese momento y una calificación que la pospone (p. ej. «Otra vez» con paso de
  1 minuto) no vuelve a la cola hasta que pasa ese tiempo; escritorio y móvil
  rechequean cada 30 segundos. Las tarjetas nuevas usan pasos cortos de
  aprendizaje (1 y 10 minutos).
- Modo Aprendizaje de práctica: reinicia la cola con todas las tarjetas y no
  modifica el estado FSRS (`rate(..., persist=false)`).
- Kanban de tareas, grafo/mapa conceptual, historial de versiones y exportación.
- Interfaz en español, inglés y chino, temas claro/oscuro y varios acentos.
- Sincronización mediante el servicio de archivos que el usuario prefiera; la
  app no impone nube propia.

## Documentos y lector PDF nativo (Fases 1–4)

- Motor **PDFium** mediante `pdfium-render` 0.9.5, cargado dinámicamente y de
  forma perezosa. No se usa PDF.js ni se descarga nada en tiempo de ejecución.
- La sección **Documentos** de la barra lateral lista la biblioteca, abre un
  documento y renderiza sus páginas como PNG. El binario no viaja por JSON:
  Tauri devuelve una respuesta binaria.
- **La importación no copia el PDF**: enlaza el archivo desde su ubicación
  original y guarda el registro en `.sinnotas/documents/links.json`. El archivo
  original nunca se modifica ni se duplica. Los PDFs que ya estén en
  `assets/pdfs/` se siguen mostrando por compatibilidad.
- Los documentos enlazados se pueden quitar de la biblioteca sin borrar el
  archivo original. Si el original desaparece, la entrada queda marcada como
  «Archivo original no encontrado».
- Límite de importación: 250 MB. Se valida la extensión, que `%PDF-` aparezca
  en los primeros 1024 bytes y, para los PDFs del vault, que la ruta esté dentro
  de la raíz.
- **Apertura explícita:** entrar en Documentos solo refresca la biblioteca; no
  abre ningún PDF automáticamente. Cada apertura, render o extracción de texto
  vuelve a validar el archivo antes de entregarlo a PDFium. Las entradas de
  `.sinnotas/documents/links.json` deben ser rutas absolutas, sin `..`, y
  resolver a un PDF real.
- **Límites de render:** 10 000 páginas por PDF, 2 400 px de ancho, 12 000 px de
  alto, 24 000 000 de píxeles y 50 000 fragmentos de texto por página. Si una
  página no cabe ni con el ancho mínimo, se rechaza con un error.
- **Rutas privadas:** el frontend recibe `relativePath` o `link:<id>`, nunca la
  ruta absoluta de un PDF enlazado.
- **Gestión de la biblioteca:** los enlaces se pueden quitar sin borrar el
  original y los PDFs copiados en `assets/pdfs/` se pueden eliminar del vault
  (solo esa carpeta). Cada enlace admite una caducidad opcional (1, 7, 30 o 90
  días; «siempre» por defecto); al caducar desaparece de la biblioteca sin tocar
  el archivo original.
- **Capa de texto seleccionable:** PDFium extrae los segmentos de texto de la
  página y el lector pinta una capa HTML transparente sobre el PNG. La selección
  se puede copiar o insertar como bullet en la nota activa con la propiedad
  `pdf-source::`.
- **Editor al lado y divisor arrastrable:** el botón «Editor al lado» muestra
  el PDF y la nota en paralelo. El divisor central se puede arrastrar para
  repartir el ancho, se ajusta con las flechas cuando tiene el foco (Mayús para
  pasos grandes), `Inicio`/`Fin` llevan a los límites, vuelve al 50 % con doble
  clic y conserva la proporción elegida en `localStorage`. La preferencia se
  mantiene entre sesiones sin afectar a otras vistas.
- **Capturas:** se puede arrastrar un rectángulo sobre la página para guardarlo
  como PNG en `assets/pdf-captures/` e insertarlo en la nota, opcionalmente
  abriendo el editor de oclusiones.
- Comandos Rust: `pdf_list`, `pdf_open`, `pdf_render_page`, `pdf_import`,
  `pdf_page_text`, `pdf_set_expiry`, `pdf_delete` y `pdf_save_capture`.
- La librería nativa vive en `src-tauri/resources/pdfium/<os>-<arch>/` y se
  obtiene con `scripts/fetch-pdfium.sh`. Los binarios no se versionan.
- **Pendiente de fases posteriores:** búsqueda, TOC, enlaces, anotaciones,
  miniaturas y pruebas con PDFs de varias columnas o texto rotado.

## Bibliografía y búsqueda de metadatos

- La vista **Bibliografía** gestiona recursos con frontmatter `bib-*`, portadas
  locales o remotas validadas y notas hijas enlazadas con wikilinks saneados.
- **Búsqueda en línea:** en «Añadir recurso» se puede pegar un DOI, un ISBN-10 o
  ISBN-13, o escribir palabras clave. Los resultados se muestran en una lista y,
  al pulsar uno, rellenan el formulario sin crear la nota automáticamente.
- **Proveedores:** Crossref para DOI y artículos; Open Library para ISBN y
  libros. Sin claves API y sin Google Books en esta versión.
- **La red ocurre solo en Rust.** El frontend nunca construye URLs ni hace
  `fetch` a los proveedores: invoca el comando `bibliography_lookup`, que aplica
  HTTPS obligatorio, hosts constantes, sin redirecciones, `rustls`, timeouts
  (5 s de conexión, 12 s total), límite de 2 MiB, `Content-Type` JSON, rate
  limit de 750 ms, máximo 16 resultados y caché en memoria de 10 minutos.
- Todo texto remoto se sanea antes de mostrarse; las portadas solo se aceptan de
  `https://covers.openlibrary.org` y la CSP amplía `img-src` únicamente para ese
  host. La búsqueda es explícita, nunca en segundo plano, y el formulario manual
  sigue funcionando sin red.
- La descarga de portadas al vault queda fuera de alcance en esta versión.

## FSRS y repaso

- FSRS-7 implementado en `src/editor/fsrs.ts`.
- Se usan los **34 pesos oficiales** de FSRS-7 (`ts-fsrs` 6.0.0), no una
  aproximación propia: `0.1104, 2.2395, 3.9221, 11.7841, 6.1686, 0.6457, ...`.
- Los ajustes de recálculo (pesos, retención deseada, intervalo máximo, pasos
  de aprendizaje) son **propios de cada mazo** (`FlashcardDeck.fsrs`, en
  `src/store/flashcard-decks.ts`); se editan en la sección *FSRS 7* del
  escritorio y en la hoja *Ajustes de FSRS* de Android. Los mazos sin
  configuración heredan valores por defecto (`deckFSRSSettings`); los que
  tenían configuración global legada la heredan al cargar
  (`FlashcardDeckRepository.load`).
- Recálculo masivo (**Ajustes → Recalcular propiedades**): por nota,
  `runFlashcardMaintenance` aplica el recálculo **con los ajustes del mazo que
  contiene la nota** (`resolveDeckParameters`); con `batchSize` 40, cede el
  hilo con rAF entre lotes y guarda página a página, así el dispositivo no se
  satura.
- Los menús selectores desplegables de la app usan `CustomSelect`
  (`src/views/custom-select.ts`): estilo de tema de la app (claro/oscuro y
  estilos visuales) en vez del nativo del sistema operativo.
- Fases de aprendizaje: pasos cortos de 1 min y 10 min antes de graduarse a
  repaso, para evitar intervalos iniciales irreales.
- El estado de aprendizaje se persiste; una tarjeta no vuelve a Review al
  recargar.
- En Learning/Relearning, **Easy** aplica `next_stability` sobre el rastro
  lento y el rápido de FSRS-7, sin reiniciar a `S0(4)`.
- Los intervalos se muestran en unidades legibles: `m`, `h`, `d`, `mo`, `y`.
- Migración: **Ajustes → Recalcular propiedades → Convertir FSRS-4.5 a
  FSRS-7** conserva estabilidad, dificultad, repasos, lapsos y pasos, añade
  `card-s-fast::` como `0.8 × estabilidad`, normaliza `card-state` y recalcula
  las tarjetas en repaso. **Restablecer FSRS** sigue disponible para empezar
  de cero.
- El modo Aprendizaje no guarda progreso; al activarlo o desactivarlo la cola se
  reinicia con todas las tarjetas para que ninguna quede oculta.
- Índice derivado de repeticiones (`repetition_index.rs`, schema v4): formato
  compacto en el directorio de datos de la app con las dos trazas (S y rápida),
  dificultad, estado, paso, flags (sanguijuela/suspendida/enterrada) y
  `card_count` por bloque. `MAX_ENTRIES` = 5 M; consulta acotada por ventana.
- Cola de repaso: primero pasos intradía, luego interday y después el resto;
  los límites diarios se aplican **después** de ordenar. Un paso que cruza la
  medianoche pasa a 1 día y cuenta contra el límite de repasos.
- Suspensión por nota (`suspended: true`) o por tarjeta (`card-suspended:: true`)
  y entierro de las regiones hermanas de una oclusión al responder una.
- Sanguijuelas: umbral y acción (avisar o suspender) configurables por mazo o
  globalmente.
- Simulador de carga de repasos en Ajustes › Repaso (`load-simulator.ts`).

## Oclusión de imagen

- Las tarjetas de oclusión guardan las regiones normalizadas (`x`, `y`, `width`,
  `height` entre 0 y 1) en la propiedad `image-occlusions::`.
- En la **pregunta** se ocultan todas las regiones. La región de la tarjeta
  activa se resalta para que el usuario sepa qué debe recordar.
- En la **respuesta** se muestra únicamente la imagen limpia: no se dibujan
  máscaras, contornos ni la región activa. Antes se volvían a pintar las demás
  regiones, un remanente de cuando se enseñaban a la vez la imagen con y sin
  oclusión.
- La vista previa de las tarjetas ajusta su caja al tamaño real de la imagen
  (`width: fit-content` y `img { width:auto; max-width:100% }`). Antes la imagen
  se dibujaba con `object-fit: contain` dentro de una caja más ancha, así que las
  máscaras se escalaban contra el espacio vacío y parecían desplazadas un ~5 %
  respecto de lo que el cursor marcó.
- Al guardar se recortan las regiones al lienzo, se aplica un tamaño mínimo y se
  redondean a 4 decimales en escritorio y Android. Así el dato guardado coincide
  con el gesto y no acumula ruido de coma flotante.
- El editor móvil y el de escritorio miden siempre contra el rectángulo real de
  la imagen (`getBoundingClientRect`), que es la misma referencia usada por el
  cursor.

## Mazos jerárquicos y selector de repaso

Los títulos de las notas también son nombres de archivo. Por eso el separador
canónico de mazos es ` → ` (U+2192), válido en Windows, macOS y Linux; `::` no
es válido en un nombre de archivo de Windows. Al crear o renombrar una nota se
aceptan `::`, `->`, `=>`, `›`, `»` y `>` como alias, pero se guardan como ` → `.
Los títulos antiguos con `::` se siguen interpretando como jerarquía y, al
renombrarlos, se convierten al separador canónico.

- `Salud mental` es un único mazo.
- `Salud mental → Ansiedad → Tema 1` crea tres niveles.
- Un título sin separador sigue siendo una nota y un mazo a la vez.
- Seleccionar un mazo marca todas sus notas descendientes. La casilla muestra
  estado marcado, desmarcado o parcial.
- Los contadores de tarjetas y notas de cada mazo suman sus descendientes.
- La búsqueda conserva los ancestros de las coincidencias y los expande; no
  cambia la selección.
- El paginado muestra **20 mazos raíz visibles por página**. Un mazo y sus hijos
  nunca se separan entre páginas; los descendientes de un mazo contraído no
  ocupan filas.
- **Marcar todo** y **Ninguna** afectan a todas las notas, no solo a la página o
  a los resultados de búsqueda visibles.
- La selección persistida sigue siendo una lista de títulos exactos de notas;
  el árbol es una capa de presentación. Al renombrar una nota se migran el
  filtro y el borrador para no perder la selección.

La lógica compartida está en `src/deck-title.ts` (separadores, normalización y
saneado de nombres) y `src/views/flashcard-decks.ts` (árbol, búsqueda,
selección y aplanado). Tiene pruebas en `src/deck-title.test.ts` y
`src/views/flashcard-decks.test.ts`.

El selector **Repasar notas** de la APK y la pestaña de Flashcards de escritorio
usan el mismo criterio:

- **Anterior / Siguiente** y contador `Página X de Y`.
- La búsqueda reinicia el paginado a la página 1.
- La selección en borrador se conserva al cambiar de página, buscar, expandir o
  marcar mazos.
- La página móvil se pinta en **lotes de 8 filas por fotograma**; así cientos de
  notas no bloquean el WebView ni hacen colapsar el modal.
- Los cambios de una selección se confirman al pulsar **Guardar mazo** en
  escritorio o Android.

La lógica pura de paginado está en `src/mobile/notes-pagination.ts` y tiene
pruebas de regresión en `src/mobile/notes-pagination.test.ts`.

### Mazos personalizados

Sobre la jerarquía de títulos, un **mazo personalizado** es una selección de
notas guardada con un nombre. Sirve para preparar juegos de repaso distintos
(exámenes, asignaturas, repasos rápidos) reutilizando las mismas notas.

- Una nota puede pertenecer a varios mazos.
- Los nombres son únicos sin distinguir mayúsculas, acentos ni espacios
  sobrantes. Si la fusión entre equipos detecta un duplicado, añade `(2)`, `(3)`…
- **Todos** es un mazo virtual permanente y el estado por defecto; no se puede
  editar ni eliminar.
- Solo hay **un mazo activo** a la vez.
- Los mazos se guardan por bóveda y se sincronizan entre escritorio y Android.
- El **mazo activo es local de cada dispositivo**: no viaja con la bóveda.
- Al renombrar una nota se actualizan todos los mazos que la contenían.

Persistencia y sincronización:

- Definiciones: `.sinnotas/flashcards/decks.json` (versión 1), con `decks` y
  `tombstones`. Las lápidas impiden que un mazo borrado reaparezca al fusionar
  con la copia de otro equipo.
- Mazo activo: `localStorage`, con una clave distinta por ruta de bóveda.
- Compatibilidad: al activar un mazo se sigue escribiendo
  `sinnotas-flashcard-pages` con la lista resuelta de notas, para versiones
  anteriores.
- La selección antigua sin mazos se migra una sola vez a un mazo llamado
  **Selección anterior** con id estable.
- Al guardar se relee la copia actual del vault y se fusiona por `id` y
  `updatedAt`; una lápida gana si es igual o posterior a la última edición.
- Al guardar un mazo se conservan las notas que siguen existiendo aunque ahora
  no tengan tarjetas (el editor solo muestra notas con tarjetas). Las notas
  borradas del vault se descartan.
- Límites defensivos: 200 mazos, 80 caracteres por nombre, 10 000 notas por
  mazo, 500 lápidas y 1 MB de archivo. El backend valida la ruta interna fija y
  escribe de forma atómica.

Interfaz:

- **Escritorio:** mosaico de gestión en **Ajustes → Flashcards → General** con
  tarjeta **Todos**, tarjetas de mazos y **+ Nuevo mazo**. Incluye editar,
  eliminar y activar. La cabecera de la vista Flashcards tiene un selector
  rápido de mazo activo.
- **Android:** acción independiente **Mazos** en el menú, botón compacto en la
  cabecera y hoja de gestión con activar, editar, eliminar y crear. El editor de
  notas existente añade el nombre del mazo y el botón **Guardar mazo**.
- Cambiar de mazo no reescanea la bóveda: solo aplica el filtro en memoria y
  reconstruye la cola. Las estadísticas por nota se calculan en una sola pasada.
- Los nombres se pintan con `textContent`, nunca como HTML.

## Safe area en Android

La APK usa un puente nativo `SinNotasSafeArea` que combina `WindowInsets` con
`ViewCompat.getRootWindowInsets`. El frontend escucha los cambios y escribe las
variables CSS `--sinnotas-safe-area-*`, de modo que la barra de estado y la barra
de navegación no tapen el contenido.

La v0.2.3 corrige también el editor completo que se abre con **Abrir páginas y
editor**. Al montar esa superficie, `src/main.ts` vuelve a instalar el puente y
el CSS de `body.mobile-full-editor` aplica `--mobile-full-safe-*` a `.headbar`,
`.sidebar-left` y `.content-scroll`. La cabecera reserva la inset superior, el
cajón lateral respeta las cuatro insets y el contenido reserva la inferior; el
layout usa `100dvh` y deja que `.view-panel` crezca con flex. El modo repaso
conserva sus propias reglas en `src/mobile/mobile.css`.

El puente se inyecta con:

```bash
npm run android:patch
```

El script `scripts/patch-android-safe-area.mjs` se ejecuta después de
`tauri android init` y antes de compilar. CI siempre regenera `gen/android` y
vuelve a aplicar el parche.

## Bóveda en Android

La APK abre el selector SAF de directorios (`show_open_dir_dialog`) para que el
usuario elija cualquier carpeta accesible. El permiso de lectura y escritura se
conserva entre reinicios con `grant_persistable_dir_access`, y la representación
serializada del `DirPath` se guarda en el frontend y se pasa a `load_vault`, que
usa `SafStorage` para leer y escribir las notas.

En el modo repaso, el primer arranque sin una bóveda guardada abre el selector
automáticamente. Si el usuario cancela o el permiso ya no es válido, se muestra
una pantalla central para volver a elegir la carpeta en lugar de cargar el
directorio privado `files`. El botón **Cambiar bóveda** usa el mismo selector.
Al pasar a **Abrir páginas y editor** se conserva la raíz seleccionada, de modo
que el editor completo trabaja sobre la misma bóveda; si aún no hay ninguna,
también ofrece el selector SAF.

El directorio privado de la aplicación
(`/data/data/com.sinnotas.desktop/files`) sigue existiendo como bóveda interna
de respaldo para el modo web y para el editor cuando se cancela la selección.
Para respaldar o sincronizar una bóveda SAF se usa el servicio de archivos que
prefiera el usuario.

## Actualizador

### Escritorio

Usa el plugin nativo `updater` de Tauri. Verifica la firma minisign del paquete
y relanza la app. En Linux el manifiesto publica dos destinos:

- `linux-x86_64`: AppImage firmado. Lo usan las instalaciones AppImage.
- `linux-x86_64-deb`: `.deb` firmado con la misma clave. El plugin 2.14+ lo
  descarga, verifica la firma y lo instala con `pkexec`/`sudo`, pidiendo
  autorización. Lo usan las instalaciones Debian/Ubuntu.

La v0.2.2 es la primera release que anuncia `linux-x86_64-deb`. Por eso, una
instalación `.deb` de 0.2.0/0.2.1 debe instalar 0.2.2 manualmente una vez; a
partir de ahí las releases siguientes, como 0.2.3, se actualizan desde la app.
La firma que valida el updater es minisign, no una firma de paquete Debian.

### Android

El WebView no puede leer los assets de GitHub Releases por CORS. Por eso la APK
usa `@tauri-apps/plugin-http` para:

1. Descargar `latest.json` desde
   `https://github.com/wulflo/SinNotas/releases/latest/download/latest.json`.
2. Validar tamaño, JSON y esquema.
3. Descargar el APK de `android-aarch64`.
4. Verificar su SHA-256 contra el manifiesto.
5. Guardarlo temporalmente en la caché privada y copiarlo a
   `Descargas/SinNotas/` mediante MediaStore (`tauri-plugin-android-fs`).

Así el APK queda en el almacenamiento público de Descargas, visible para los
gestores de archivos y para el instalador de Android. No se usan permisos
legacy de almacenamiento: `minSdk 33` y MediaStore permiten escribir archivos
propios en Descargas. La instalación sigue siendo manual: la app no ejecuta ni
instala el APK.

El flujo se verificó en Android con 0.2.6 → 0.2.7: el APK quedó en
`Descargas/SinNotas/`, se abrió desde el gestor de archivos y se instaló
manualmente. Si MediaStore encuentra un nombre repetido, agrega un sufijo y la
interfaz muestra el nombre real del archivo.

**Fix 0.2.0/0.2.1:** GitHub sirve los assets de release como
`application/octet-stream`, incluso cuando el contenido es JSON. El código
anterior rechazaba cualquier `Content-Type` que no contuviera `json` y mostraba
*“La respuesta de GitHub no es un manifiesto JSON”*. Ahora no se valida esa
cabecera: mandan el límite de tamaño, `JSON.parse` y `parseReleaseManifest`.

La v0.2.0 ya instalada conserva el bug, así que hay que instalar la APK corregida
manualmente una vez. Después, el flujo de actualización funciona con releases
nuevas.

## Grafo y mapa conceptual

La vista de grafo usa un modelo de física de fuerzas propio con selección,
arrastre de nodos, paneo, zoom con rueda, doble clic para recentrar y reglas de
color por nombre. El revelado se hace por lotes para no congelar la interfaz.
El banco de pruebas interactivo está en `graph-harness.html`:

```bash
npm run dev
# abrir http://localhost:1420/graph-harness.html
```

Debe mostrar `HARNESS PASS`. Al tocar el grafo hay que ejecutar la suite y el
harness.

## Ajustes de interfaz (0.4.3)

Correcciones de solo CSS en `src/style.css`; no cambian HTML ni TypeScript.

- **Mapa conceptual:** los botones de `.concept-map-tools .btn-icon` (zoom,
  recentrar y cerrar) miden 28×28 px, un 30 % menos que los 40×40 px del
  encabezado de ajustes, y usan `calc(17px * var(--ls-font-scale, 1))`. El
  `gap` de la barra pasa a 6 px.
- **Oclusión de imagen:** el cierre del diálogo
  (`.image-occlusion-header .btn-icon`) se mantiene en 40×40 px; los botones de
  la toolbar (escalar, rotar, alinear, distribuir) usan `min-height: 40px` y
  `padding: 8px 12px`. "Guardar oclusiones"
  (`.image-occlusion-footer .btn-primary`) deja el estilo píldora y usa el
  primario canónico: `border-radius: 8px`, fondo degradado del acento, texto
  `--ls-accent-foreground`, sombra y estados hover/activo propios.
- **Tareas en modo canvas:** `--ls-kanban-card-bg` sube de `#17191f` a
  `#1e242d` y la sombra se suaviza (`rgba(0,0,0,0.15)` y `rgba(0,0,0,0.05)`)
  para que las tarjetas se distingan del fondo sin oscurecerse.
- **Flashcards:** `.flashcard-box` limita su alto a `90vh` y
  `.flashcard-content` añade `overflow-y: auto` y `scrollbar-gutter: stable`,
  de modo que la rueda del ratón hace scroll dentro de la tarjeta cuando el
  contenido excede el alto. Las flechas direccionales no cambian.

## Regresiones corregidas en repaso

- **Imágenes de tarjetas:** `review-app.ts` ya no confía ciegamente en la URL
  del protocolo `asset:`: la prueba con un `Image()` y, si no carga, lee los
  bytes con `read_image_data` y usa una URL `blob:`. Así una ruta canónica
  válida pero un protocolo de assets no disponible ya no muestra «No se pudo
  cargar la imagen de esta tarjeta». Es el mismo respaldo que ya usaba el
  editor de escritorio en `resolveDisplayImageUrl`.
- **Selector «Mazo» de la hoja FSRS:** se migra con `CustomSelect` igual que la
  acción y el ancla de recálculo, así que el menú sigue el tema de la app en
  lugar del menú nativo del sistema.
- **Rueda del ratón:** se retiró `overscroll-behavior: contain` de
  `.flashcard-content`, `.flashcard-image-scroller` y
  `.mobile-image-viewport`. Esos contenedores casi nunca desbordan; al
  contener el scroll, la rueda tampoco se encadenaba al contenedor padre y
  parecía no funcionar dentro de la tarjeta. Ahora, si el contenido desborda,
  se desplaza dentro; si no, la rueda mueve la vista o el repaso.

## Cache de metadatos y watcher

Las bóvedas locales usan un índice binario en el directorio de datos de la app (fuera de la bóveda) para que
un arranque caliente solo procese notas nuevas o modificadas. Un watcher nativo
aplica cambios externos de forma incremental. El benchmark crea 5.000 notas y
compara arranque frío/caliente:

```bash
scripts/benchmark-cache.sh
# o: cargo run --release --manifest-path src-tauri/Cargo.toml --example cache_benchmark -- 5000
```

Los resultados registrados están en [BENCHMARK.md](BENCHMARK.md).

## Seguridad

- Las operaciones de archivos se limitan a la bóveda activa.
- `resolve_vault_path` rechaza `..`, rutas absolutas fuera de la raíz, bytes NUL,
  symlinks que escapan de la bóveda y URIs `content://`, `file://` o `http://`.
- El registro de documentos PDF y las capturas se resuelven con
  `resolve_vault_path`; las capturas usan `create_new` para no seguir enlaces
  existentes. Las entradas de `links.json` se validan antes de abrir.
- Documentos no autoabre PDFs. Al abrir, renderizar o extraer texto se revalida
  la cabecera `%PDF-` y el tamaño; el motor limita páginas, dimensiones,
  píxeles y fragmentos de texto.
- La API de PDF no serializa rutas absolutas: solo `relativePath`, `link:<id>`,
  `linked` y `missing`.
- Las portadas remotas de Bibliografía pasan por
  `resolveAllowedRemoteImageUrl`: solo se aceptan `http(s)` públicos y se
  rechazan hosts privados, `localhost` y URLs protocol-relative inseguras. En
  Tauri la CSP sigue bloqueando las imágenes remotas; en modo web se permite una
  URL pública validada.
- En modo web las portadas subidas se validan por magic bytes (PNG, JPEG, GIF,
  WEBP o BMP) y se rechaza SVG. Tauri acepta SVG solo si `validate_image_file`
  confirma que no tiene contenido activo. El modo web no añade CSP en esta fase
  y no se considera un entorno soportado para bóvedas no confiables.
- La búsqueda de metadatos de Bibliografía se ejecuta solo en Rust con hosts
  constantes, HTTPS, sin redirecciones, `rustls`, timeouts, límite de respuesta,
  rate limit y caché en memoria. El frontend no envía URLs ni recibe el cuerpo
  remoto; los errores usan códigos estables y el texto remoto se sanea antes de
  mostrarse.
- El portapapeles pasa por una lista blanca; nunca se inyecta HTML crudo.
- La CSP solo permite `self` e IPC. Las descargas las hacen plugins nativos.
- Android accede solo a la carpeta que el usuario autoriza mediante el selector
  SAF y conserva ese permiso; no solicita acceso global al almacenamiento.
- `allowBackup=false` en el manifiesto Android.
- La APK release se firma con la clave de release; los secretos solo existen en
  el paso de firma de CI.
- El actualizador Android verifica SHA-256 antes de ofrecer el archivo.

## Rendimiento

- Caché binaria de metadatos en el directorio de datos de la app (fuera de la bóveda) para arranques calientes.
- Watcher nativo para cambios externos.
- Escaneo de flashcards por lotes con caché y cancelación.
- Listas virtuales para grandes volúmenes.
- Grafo con revelado por lotes y física estable.
- Selector de notas móvil paginado y con render escalonado.
- Sin `backdrop-filter` en las superficies que ocupan toda la ventana
  (`.main-container`, `.sidebar-left`) ni en los velos de modal: el fondo que
  difuminan es un degradado suave, así que el efecto era casi invisible, pero
  obligaba a reprocesar la ventana completa en cada repintado. Medido en
  rasterización por software: escribir pasaba de ~100 fps a ~30 fps. Los
  desenfoques de superficies pequeñas (cabecera, avisos, menús flotantes) se
  mantienen.

## Requisitos y comandos

- Node.js 24 o superior.
- Rust estable.
- JDK 17 o superior para Android.
- Android SDK/NDK para compilar la APK.

```bash
npm install
npm run dev
npm test
npx tsc --noEmit
npm run build
cargo test --manifest-path src-tauri/Cargo.toml --lib
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

### Build Android local

```bash
npm ci
npm run tauri android init -- --ci
npm run android:patch
# La APK usa su propio logo (icon-manifest.android.json); no cambia los
# iconos de escritorio.
npm run android:icons
VITE_APP_MODE=flashcards npm run tauri android build -- --apk --debug --target aarch64
```

No hace falta Android Studio: con SDK/NDK, build-tools y un JDK alcanza. La APK
debug se firma con la clave debug y no puede actualizar una release firmada con
la clave de release.

### CI y publicación

- `.github/workflows/ci.yml`: lint/test, APK debug y APK release firmada en
  `master` o por `workflow_dispatch`. Publica artefactos, no crea releases.
- `.github/workflows/release.yml`: se dispara con tags `v*`, genera los paquetes
  de escritorio, la APK, `latest.json` y publica la release. El job Linux firma
  además el `.deb` con `tauri signer sign --app-version` y sube `.deb.sig`.
- `scripts/prepare-release-assets.mjs` exige `linux-x86_64-deb` y falla si
  falta el `.deb` o su firma, igual que con el resto de plataformas.
- El `latest.json` se genera y publica solo desde el workflow de release; un
  artefacto local de CI no actualiza el manifiesto.
- Secretos de firma Android: `ANDROID_KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`,
  `KEY_PASSWORD`, `KEY_ALIAS`.
- Secretos del updater de escritorio: `TAURI_SIGNING_PRIVATE_KEY`,
  `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

### Publicar una release sin errores

El workflow de release se dispara **solo** con un tag que empiece por `v` y
compara el número del tag con **cinco** archivos. El procedimiento completo está
en [`docs/RELEASE.md`](./RELEASE.md). Para publicar la `0.8.3`:

```bash
# 1. Las cinco versiones deben ser idénticas
node -p "require('./package.json').version"
node -p "require('./src-tauri/tauri.conf.json').version"
sed -n 's/^version[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' src-tauri/Cargo.toml | head -n 1
sed -n '/^name = "sin-notas"$/{n;s/^version = "\([^"]*\)".*/\1/p;}' src-tauri/Cargo.lock | head -n 1
sed -n "s/^version: '\([^']*\)'.*/\1/p" snapcraft.yaml | head -n 1

# 2. Commit y tag anotado sobre ese commit
git add -A
git commit -m "chore: release v0.8.3"
git tag -a v0.8.3 -m "v0.8.3"              # el tag SIEMPRE lleva la v

# 3. Empujar y comprobar que arrancó el workflow
git push origin master
git push origin v0.8.3
gh run list --workflow=release.yml --limit 1
```

Puntos que causan el error de “número de release distinto” o `already_exists`:

- **El tag no lleva `v`.** Un tag `0.2.8` no dispara `release.yml` (filtro
  `v*`), así que GitHub guarda una release sin artefactos y `latest.json`
  devuelve 404.
- **El tag no coincide con las cinco versiones.** El job `validate` falla antes
  de compilar. El número de `latest.json` se genera sin la `v`; no se debe
  escribir a mano.
- **La release se creó o guardó antes en la interfaz web.** Al pulsar
  *Save release* GitHub crea el tag en el commit que elija la UI, no en el
  commit local. Después, el workflow intenta publicar sobre un tag que ya
  apunta a otro sitio y falla con `already_exists` o con una release vacía.
  La release se crea **solo** dejando que el workflow la genere desde el tag.
- **Se reutiliza un tag viejo.** Si el tag ya existe en otro commit, hay que
  borrarlo en local y en remoto, volver a crearlo sobre el commit correcto y
  empujarlo con `--force`. Nunca se edita una release a mano para “arreglar”
  el número.

En la primera publicación de la v0.2.8 el tag se empujó junto con `master` y
GitHub no inició el workflow de Release; no se pudo confirmar la causa. Se
resolvió borrando el tag remoto y volviéndolo a crear sobre el commit correcto.
La comprobación con `gh run list --workflow=release.yml` es obligatoria después
de cada push: si no aparece el run, se borra el tag remoto, se vuelve a crear
sobre el commit correcto y se empuja de nuevo.

### Microsoft Store (MSIX)

La Store firma los paquetes MSIX después de la certificación, así que este
canal no necesita certificado de CA ni la clave del updater. La app se instala
en `WindowsApps` (solo lectura) y las actualizaciones las gestiona la Store;
por eso la build de tienda **no compila** `tauri-plugin-updater`.

- Workflow: `.github/workflows/store-msix.yml` (solo `workflow_dispatch`).
- Genera un `.msix` sin firmar como artifact de Actions; no toca GitHub
  Releases ni `latest.json`.
- Compila con `npm run build:store`, que usa
  `--no-default-features --features microsoft-store` y
  `src-tauri/tauri.store.conf.json`.
- Identidad actual en Partner Center:
  - `Package/Identity/Name`: `wulflo.SinNotas`
  - `Package/Identity/Publisher`: `CN=7F51EF66-8407-4798-A8F4-3C4A407DA359`
  - `Package/Properties/PublisherDisplayName`: `wulflo`
  - `Package Family Name`: `wulflo.SinNotas_m5406cz1kxss8`
  - Store ID: `9N9TFK88D7JK`
- El workflow usa esos valores por defecto. Si se recrea el producto o cambia
  la identidad, se puede sobrescribir con las variables de repositorio
  `MS_STORE_PACKAGE_NAME` y `MS_STORE_PUBLISHER`.
- Privacidad para la ficha de la Store:
  `https://github.com/wulflo/SinNotas/blob/master/PRIVACY_POLICY.md`.

El manifiesto MSIX se genera desde
`packaging/windows-store/AppxManifest.template.xml` con
`node scripts/prepare-store-msix.mjs`. La versión de `package.json` se
convierte a cuatro componentes (`0.4.10` → `0.4.10.0`); cada envío a la Store
debe subir ese número.

Antes de enviar el paquete conviene probarlo en Windows con un certificado
autofirmado (`Add-AppxPackage`), pero ese certificado **no** se sube a Partner
Center. WebView2 tiene que estar instalado en el sistema (Windows 10/11 lo
trae con Edge); si falta, la app no arranca dentro del MSIX.

Con el PFN `wulflo.SinNotas_m5406cz1kxss8`, los datos que la app escriba en
`%APPDATA%` quedan virtualizados en
`%LOCALAPPDATA%\Packages\wulflo.SinNotas_m5406cz1kxss8\LocalCache\Roaming\`.
Las bóvedas elegidas en Documentos siguen siendo accesibles porque el paquete
declara `runFullTrust`.

## Datos de la release Android

- Paquete: `com.sinnotas.desktop`
- Última release publicada: `0.8.3` (`versionCode 8003`)
- `minSdk 33`, `targetSdk 37`
- Arquitectura: `arm64-v8a`
- Firma release esperada (SHA-256 del certificado):
  `fd3aa8bff77d23bfad24fc4a0c6eb50cdfa3f822611e4ea6a12b78ddcee25b2c`
- DN: `CN=Sin Notas, OU=Android, O=SinNotas, L=Bogota, ST=Bogota, C=CO`

## Limitaciones conocidas

- Las bóvedas externas en Android dependen del acceso SAF autorizado por el
  usuario; no se interpretan URIs como rutas locales. Si se revoca el permiso o
  se mueve la carpeta, hay que volver a elegirla desde la pantalla de bóveda.
- Los snapshots del editor completo siguen siendo una función de escritorio:
  el backend los resuelve con rutas de filesystem y no están disponibles sobre
  una bóveda SAF.
- La APK abre en modo repaso. El editor completo, con diarios, Kanban, grafo y
  mapa conceptual, se abre desde **Abrir páginas y editor**.
- El fix de safe area del editor completo se validó con estilos computados en el
  navegador; falta confirmarlo en un dispositivo Android real.
- La actualización automática de `.deb` no se probó de extremo a extremo en
  hardware real: requiere `pkexec`/`sudo` y una instalación 0.2.2 previa.

## Implementaciones pendientes

- **Frontera IPC completa (pospuesta, no para ahora).** `src/tauri/commands.ts`
  centraliza parte de las llamadas `invoke`; el resto sigue disperso en
  `desktop.ts`, `views/pdf-view.ts`, `settings/maintenance-panel.ts`,
  `mobile/review-app.ts`, `views/omnibar.ts`, `services/updater.ts`,
  `mobile/card-image-preview.ts` y tres módulos sueltos (2026-12-18: 31 dentro
  del módulo y 51 fuera). Es mecánico y de bajo riesgo semántico comparado con
  la modularización de Desktop/Mobile, pero ancho y fácil de romper por nombres
  de comando o claves de payload que `tsc` no valida. Plan acordado al
  retomarlo: prohibir `invoke` fuera de `commands.ts` solo para archivos nuevos,
  migrar por área (PDF, Mobile, Ajustes y el resto) y dejar `desktop.ts` para el
  final por subsistemas, con la suite completa entre tandas.

## Compatibilidad con versiones antiguas

- Una app v0.2.0 instalada no puede autoactualizarse por el bug del
  `Content-Type`; requiere instalar la APK corregida manualmente una vez.
- Una instalación `.deb` de 0.2.0/0.2.1 debe instalar 0.2.2 manualmente una vez;
  desde 0.2.2 el updater ya puede descargar e instalar el `.deb`.

## Verificación actual

- `npx tsc --noEmit`: correcto.
- `npm test`: **1814 pruebas en 250 archivos** (2026-12-18); incluye los pesos
  oficiales de FSRS-7, los vectores dorados de intervalos y las regresiones de
  oclusión. Además de mazos con ajustes de FSRS por mazo, los selectores
  desplegables de la app usan `CustomSelect` (estilo de tema de la app).
- Ajustes de interfaz 0.4.3 (mapa conceptual, oclusión, tareas canvas y scroll
  de flashcards): solo CSS; `npx tsc --noEmit`, `npm test` y `npm run build`
  pasan. Falta la comprobación manual en la app Tauri, no solo en modo web.
- Regresiones de repaso (imágenes, selector de mazo y rueda del ratón):
  implementadas y verificadas en navegador; `npx tsc --noEmit`, `npm test`
  (1814 pruebas en 250 archivos) y `npm run build` pasan. Falta abrir una tarjeta
  con imagen y probar la rueda en la app Tauri real.
- `cargo check --manifest-path src-tauri/Cargo.toml --lib`: correcto.
- Lector PDF Fases 1–4: 12 pruebas Rust (`cargo test ... pdf`), incluidas la
  carga de PDFium, el render PNG, la extracción de texto, las capturas y la
  caducidad/borrado de documentos.
- CI de `master`: lint/test, APK debug y APK release firmada.
- Safe area del editor completo: estilos computados en navegador con inset
  superior 24 px e inferior 16 px; `.headbar` mide 72 px, el cajón lateral y el
  contenido reservan sus insets y el layout encaja en el viewport.
- Release v0.2.3: APK `versionName 0.2.3` / `versionCode 2003`, firmas v3,
  `.deb.sig` y `latest.json` verificados; las URLs de AppImage, `.deb`, Windows,
  macOS y Android devuelven 200. Las firmas minisign del AppImage y del `.deb`
  se validaron contra la clave pública del updater.
- Release v0.2.6: APK `versionName 0.2.6` / `versionCode 2006`; el SHA-256 del
  APK coincide con `latest.json`, las URLs devuelven 200 y las firmas minisign
  del AppImage y del `.deb` se validaron contra la clave pública del updater.
- Release v0.2.7: APK `versionName 0.2.7` / `versionCode 2007`; el SHA-256 del
  APK coincide con `latest.json`, las URLs devuelven 200, las firmas minisign
  del AppImage y del `.deb` se validaron y el certificado Android es el mismo
  que el de 0.2.6.
- Release v0.2.8: publicada como *latest*; APK `versionName 0.2.8` /
  `versionCode 2008`, paquete `com.sinnotas.desktop`, `minSdk 33` y
  `targetSdk 37`. El SHA-256 del APK
  (`54e47dfe23d9151a3a65941ba279e948281f416aa62bf00fa66de8f72f5c3a35`)
  coincide con `latest.json`; `latest.json` declara `version: "0.2.8"` e incluye
  Linux (`AppImage` y `.deb`), Windows, macOS universal y Android. Las descargas
  de `latest.json` y del APK devuelven 200. En local, los pesos oficiales de
  FSRS-7 están aplicados, las 422 pruebas y `tsc --noEmit` pasan, la respuesta
  de oclusión ya no dibuja máscaras y la vista previa ajusta su caja al tamaño
  real de la imagen.
- Oclusión de imagen, medición en navegador: con el CSS anterior una imagen
  vertical 400×1200 dejaba la caja de la máscara un **72,1 %** más ancha que la
  imagen visible; con `width: fit-content` y la imagen en `width: auto` la caja,
  la imagen y la capa de máscaras coinciden al píxel (0 % de desajuste).
- Actualización Android 0.2.6 → 0.2.7: APK guardado en `Descargas/SinNotas/`,
  visible desde el gestor de archivos e instalado manualmente.
- Alineación de bullets con propiedades: verificada en navegador midiendo la
  posición horizontal de los bullets; todos coinciden dentro de la misma
  jerarquía.
- El generador de `latest.json` normaliza los espacios de los assets a puntos,
  igual que GitHub, para que las URLs publicadas coincidan con los nombres
  reales de los archivos.

## Política de documentación

La documentación técnica y de estado vive en este archivo: `docs/SinNotas.md`.
El README de la raíz es el punto de entrada y enlaza aquí.

Las fases largas que pueden interrumpirse registran en este archivo el estado,
los archivos tocados, los pendientes y las reglas para reanudar sin borrar
código parcial. No se crean checklists nuevos por área.

## FASE 4 + FASE 5 + FASE 6 + FASE 7 (anillo 10 + estructura mensual)

- **FASE 4** full-switch: fuente mensual única `.sinnotas/progress/{reviews,focus}/<YYYY>/<MM>.txt`; pasado inmutable; solo mes actual; sin plano; sin espejo `mirrorMonthly`; `undone-target=(a)`; `ring=10` (TS+Rust); `read/write_review_stats` + `read/write_focus_stats` monthly; `clear_review_stats_scope`; `list_progress_files`; `web` monthly. (Detalle en `docs/FORMATO-REPASOS.md`.)
- **FASE 5** mantenimiento Ajustes Desktop+Mobile: `detectProgressCorruption`/`repairProgressFile` (puros) + `src/editor/progress-maintenance.ts`, `src/store/progress-maintenance.ts`, comandos `list_progress_files_cmd`/`repair_monthly_stats_file`/`repair_review_ring_file`; regenerar con backup, honesto; clearScope/purge. **Eliminación total del átomo de progreso**: quitada `src/periodic-elements.ts`, tarjeta `#flashcard-growth-tree`, `#flashcard-points-badge`, `updateFlashcardProgress*`, `render*Stage`, CSS `.focus-tree/.atom-*/.mol-*`, `points`, i18n; panel de productividad = Pomodoro + Actividad.
- **FASE 6** verificación: tsc + `npm test` 123/1011 + build + cargo 170 + fmt + clippy + check-doc-drift + `git diff --check` + runtime web; no click-test Tauri real (honesto).
- **FASE 7** documentación: `docs/FORMATO-REPASOS.md` reescrito (monthly única, pasado inmutable, ring=10, mantenimiento, undone-target, formato intacto); skills `estructure`/`calidad-pruebas` sincronizadas; `check-doc-drift`.
- Archivos tocados: `src-tauri/src/lib.rs`, `review_ring.rs`, `src/store/{review-progress,pomodoro,review-stats-web,pomodoro-web,progress-maintenance}.ts`, `src/editor/{review-stats,progress-maintenance,monthly-stats,review-ring}.ts`, `src/tauri/commands.ts`, `src/{desktop,mobile/review-app,i18n,style.css,index.html}`, `scripts/check-doc-drift.mjs`, `.agents/skills/*`, `docs/*`, `CONTRIBUTING.md`; `src/periodic-elements.{ts,test.ts}` eliminados.
- Verificación y pendientes: detalle en el anexo archival siguiente. No se hizo click-test en app Tauri real; no se afirma. No se commitea.

### Anexo archival: checklist temporal de anillo 10 + estructura mensual

El checklist temporal `CHECKLIST-ANILLO-10-ESTRUCTURA-MENSUAL.md`, que estuvo en la raíz
durante las fases 4–7, se retira de la raíz y su registro queda aquí. El texto completo
sigue recuperable en git: `git show 8ccc547:CHECKLIST-ANILLO-10-ESTRUCTURA-MENSUAL.md`.

Estado real al cerrarlo (corrige el encabezado obsoleto que marcaba FASE 5–7 como
pendiente, aunque el cuerpo ya las daba por completadas): FASE 0, 1, 2 (infra aditiva
F2.2–F2.6; F2.1 conservado hasta el full-switch), 3, 4, 5, 6 y 7 — todas completadas
y verificadas en código.

Decisiones que quedan vigentes (detalle en `docs/FORMATO-REPASOS.md`):

- Fuente única mensual `.sinnotas/progress/{reviews,focus}/<YYYY>/<MM>.txt`; pasado
  inmutable; solo el mes actual se sobrescribe; sin archivos planos ni espejo
  `mirrorMonthly`; el merge máximo ocurre al leer.
- Ring de 10 entradas como fuente de undo/redo; `undone-target=(a)`: `undone` se
  contabiliza en el mes actual y `applied` del pasado queda intacto; neto global
  `max(0, Σapplied − Σundone)`.
- Sin migración de datos de usuarios (versión sin liberar); formato `v1` intacto
  (monthly solo cambia la ruta en disco).
- Mantenimiento de Ajustes Desktop + Mobile: `detectProgressCorruption` /
  `repairProgressFile` puros, con backup; regenera sintaxis, no recupera contadores
  perdidos. `clearScope`/purge borran meses pasados, no los reescriben.
- Eliminación total del átomo de progreso (FASE 5): panel de productividad = Pomodoro
  + Actividad.

Verificación registrada en su cierre (2026-12-04): `npx tsc --noEmit`, `npm test`
(123 archivos / 1011 pruebas), `npm run build`, `cargo test ... --lib --locked`
(170 pasadas, 1 ignorada), `cargo fmt --all -- --check`, `cargo clippy --locked
-- -D warnings`, `node scripts/check-doc-drift.mjs` y `git diff --check`: todo en
verde. Runtime verificado en web; **no** se hizo click-test en la app Tauri real,
así que no se afirma.

## Limpieza de código muerto (fases 1–2, 2026-12-04, diff sin commitear)

Trazabilidad de la limpieza segura tras `6a16271`: raíz y temporales (fase 1) y
backend Rust / frontera IPC (fase 2). No se cambió el comportamiento vigente.

- **Raíz:** eliminados `.sinnotas/`, `bench_mobile.mjs`, `bench_simple.mjs` y el
  checklist temporal `CHECKLIST-ANILLO-10-ESTRUCTURA-MENSUAL.md` (archivado arriba).
- **Comandos Rust retirados** de `lib.rs` y `invoke_handler!`: `read_page`,
  `read_page_revisions`, `pdf_unlink`, `cancel_legacy_review_logs`,
  `save_focus_stats_monthly`, `append_focus_stats_monthly`,
  `save_review_stats_monthly`, `append_review_stats_monthly`. Se conservan
  `load_focus_stats_monthly`/`load_review_stats_monthly` (mantenimiento) y
  `read_note_created_times` (Desktop). `pdf::unlink` sigue vivo dentro de
  `pdf/storage.rs::delete_document`, por lo que no se borró.
- **Frontera TS:** retirados los wrappers de cancelación y de las cuatro escrituras
  mensuales de `src/tauri/commands.ts` y sus aserciones en `commands.test.ts`;
  actualizados `Estructure.md`, `CONTRIBUTING.md` y `docs/FORMATO-REPASOS.md`.
- **Helpers y tests:** eliminados `active_root_and_storage`, el helper de lectura
  de revisiones fuera de tests, los helpers JSON legacy de repasos
  (`merge_review_progress_json*`, `review_progress_cutoff_date`,
  `progress_entry_is_recent`, `group_review_entries_by_month`, `valid_review_month`,
  `months_back`, `recent_months`, `merge_index_months`, `months_of_year`,
  `months_for_scope`, `current_year_month`) y los tests que solo los ejercitaban.
  Se conserva `REVIEW_PROGRESS_MAX_BYTES` (tope de lectura en producción) y las
  constantes `REVIEW_STATS_PATH`/`FOCUS_STATS_PATH` de Rust: siguen usándose en
  `validate_progress_relative_path` y `progress_file_max_bytes`. Sí se retiraron
  sus exports TS sin consumidor en `src/editor/{review-stats,pomodoro-stats}.ts`.
- **Clippy:** corregidos los 4 avisos previos (`legacy_review_purge.rs::306`,
  `repetition_index.rs::428` y dos tests de `lib.rs`); dos desaparecieron al borrar
  los tests correspondientes.
- **Verificación:** `npx tsc --noEmit`, `npm test` (124 archivos / 1023 pruebas),
  `npm run build`, `cargo test --lib --locked` (162 pasadas, 1 ignorada),
  `cargo fmt --all -- --check`, `cargo clippy --all-targets --locked -- -D warnings`,
  `node scripts/check-doc-drift.mjs` y `git diff --check`: todo en verde.

### Fase 3: TypeScript sin consumo en producción (diff sin commitear)

- «Todas las páginas»: eliminados `src/views/all-pages-filters.ts` y
  `src/views/all-pages-filters.test.ts`,
  el tipo `AllPagesQuickFilterId`, la constante `ALL_PAGES_QUICK_FILTER_IDS`, el campo
  `quickFilters` de `AllPagesViewConfig` y su normalización; `all-pages-view.ts` ya no
  fuerza el array vacío. No hay regresión: los botones de filtros rápidos ya estaban retirados.
- `store/export.ts`: solo queda `serializePageAsPlainText()` (con `plainTextBlocks`),
  usado por `desktop.ts`. Eliminadas las exportaciones globales (`exportVaultAsMarkdownZip`,
  `exportVaultAsMarkdown`, `exportVaultAsJson`, `exportVaultAsCsv`, `printVaultAsPdf`),
  `safeCsvCell` y sus helpers; `export.test.ts` conserva las pruebas de texto plano.
  Si se quiere recuperar la exportación global en la UI, se decide antes de reintroducirla.
- `editor/monthly-stats.ts`: reducido a `filterDaysByMonth`; eliminados los helpers de
  rutas/parseo/serialización y `monthKeyOf`, que solo usaba `monthly-stats.test.ts`.
- `review-analytics.ts` / `review-heatmap.ts`: retiradas las variantes por eventos
  (`buildReviewAnalytics`, `statsDayNet`, `buildReviewHeatmapYear`,
  `buildReviewHeatmapQuipu`, `reviewHeatmapEntriesFromStats`) y sus tests dedicados;
  se conservan las variante `*FromStats` / `*FromMonths` usadas por Desktop y Mobile.
- Exports sin consumidor retirados: `setFlashcardLearnAheadMs` (`flashcardLearnAheadMs`
  queda fijo en 0), `resetUpdateState` / `getUpdateState` / `isUpdateSupported`,
  `isFlashcardsMode`, `requestReviewMode` / `requestDesktopEditor` (los tests usan
  `requestMobileMode` / `requestDesktopMode`), `deckTitleKey` (y su `keyCache`) y
  `joinEscapedFields`.
- Verificación: `npx tsc --noEmit`, `npm test` (123 archivos / 1000 pruebas), tests
  dirigidos de `commands`, `monthly-source`, `review-analytics` y `review-heatmap`,
  y `node scripts/check-doc-drift.mjs`: todo en verde.
  Documentación derivada actualizada en el mismo cambio (`Estructure.md`,
  `calidad-pruebas`, `diseno-visual`, `vault-performance-guard`, `FORMATO-REPASOS.md`).

### Fase 4: CSS muerto y tests acoplados (diff sin commitear)

- `style.css`: retiradas todas las reglas de las 32 clases sin productor verificado
  (barra/panel de productividad antiguo, filtros rápidos de «Todas las páginas»,
  botón F16 de cambio a repaso y restos de sidebar, bóveda, imágenes, wikilinks,
  menús, Kanban, snapshots, diálogos, oclusión, explorador, diarios, cloze y badges).
  No se tocaron `.katex-display` ni clases interpoladas (`--bib-status`, `.handle-*`,
  `.markdown-align-*`).
- `mobile.css`: retiradas las 26 clases muertas (oclusión antigua, navegación/drawer
  viejo, acentos sobrantes, filtros de tareas y `cycle-glow`) y el bloque
  inaplicable `body.mobile-full-editor` (`.app-shell`, `.main-area`, `.workspace`,
  `.mobile-editor-only`, `.sidebar-left`): esa superficie carga `style.css`, no `mobile.css`.
- `src/mobile/pomodoro-layout.test.ts`: la aserción del borde apuntaba al selector
  muerto `.mobile-pomodoro-row .mobile-task-filter`; ahora comprueba
  `.mobile-pomodoro-row .mobile-secondary`, que es lo que genera `review-app.ts`.
- Verificación: `npx tsc --noEmit`, `npm test` (123 archivos / 1000 pruebas),
  `npm run build`, llaves equilibradas en ambas hojas, `node scripts/check-doc-drift.mjs`
  y `git diff --check`: todo en verde. Sin commit.

### Fase 5: i18n (diff sin commitear)

- Añadidas al chino las 9 claves que solo existían en inglés
  (`examinadas`, `Se examinaron`, `tarjetas, pero ninguna necesitaba cambios.`,
  `Tarjetas procesadas:`, `Propiedades FSRS borradas de`, `tarjeta(s).`,
  `todas las tarjetas`, `la tarjeta seleccionada`, `No hay tarjetas detectadas.`).
  Las dos últimas no tenían consumidor y fueron retiradas en el mismo bloque con
  el resto de claves huérfanas; las otras siete están vivas en `desktop.ts`.
- Eliminadas 163 claves huérfanas de `englishBySpanish` y `chineseBySpanish` (filtros
  rápidos de «Todas las páginas», interruptor del panel de productividad, átomo de
  progreso, exportación global, textos del antiguo flujo de superficie, etc.).
  Se conservaron dos claves largas del grafo que el test de cobertura lee del HTML
  con espacios normalizados. Diccionarios balanceados: 1175/1175 entradas; sin
  claves solo en un idioma.
- Corregida en `canonicalSpanish()` la regla invertida de `^Nota "(.+)" creada$`:
  devuelve la forma canónica en español, no `Page "…" created`.
- Verificación: `npx tsc --noEmit`, `npm test` (123 archivos / 1000 pruebas),
  tests de cobertura i18n, `npm run build`, `node scripts/check-doc-drift.mjs` y
  `git diff --check`: todo en verde. Sin commit.

### Corrección P-01 y editor de nota Mobile (diff sin commitear)

- `services/seed-image.ts` (nuevo): `SEED_IMAGE_URL` con import `?url` e
  `installSeedImage()` con flag, guard de `p-flashcards`, ramas Tauri/web/SAF y
  `try/catch`. `desktop.ts` y `review-app.ts` delegan en él; el `new URL(...,
  import.meta.url)` que quedaba sin resolver en el bundle Desktop desaparece.
  Test `seed-image.test.ts` y comprobación post-build
  `scripts/check-seed-image-asset.mjs`, añadida a `.github/workflows/ci.yml`.
- Editor de nota Mobile: `parseMobileNoteBlock()` oculta `image-occlusions::` y
  `occlusion-mode::` del texto junto a la imagen (antes se veían en la preview),
  y `renderNoteBlockTree()` reserva `.block-children` para listas anidadas (antes
  la lista raíz pintaba una guía de sangría sin bullet). Tests en
  `note-block-render.test.ts`.
- Verificación: `npx tsc --noEmit`, `npm test` (124 archivos / 1011 pruebas),
  `npm run build` en modo Desktop y `flashcards`, preview estático en `:1422`
  (PNG con hash 200, flag activo, 0 errores de consola, imagen visible en ambas
  superficies), tema claro y oscuro, `node scripts/check-doc-drift.mjs` y
  `git diff --check`: todo en verde. Sin commit.

### Correcciones P-02 y P-03 (diff sin commitear)

- `store/vault.ts`: la nota de bienvenida enumera las **9** vistas (añade
  «Panel de productividad»); `seed-vault.test.ts` protege el texto.
- `views/pdf-view.ts`: los ~30 estados de `setStatus()` usan `translate()`;
  los errores componen `translate(clave) + ": " + errorMessage(error)` y la
  caducidad separa el número de días del sufijo traducido. Claves nuevas en
  `i18n.ts` (es/en/zh), lista `dynamic` ampliada en `i18n-coverage.test.ts` y
  guardia estático `pdf-view-status-i18n.test.ts` (paréntesis balanceados,
  no prohíbe las claves españolas dentro de `translate()`).
- Verificación: `npm test` (125 archivos / 1015 pruebas), `npx tsc --noEmit`,
  `npm run build`, `node scripts/check-doc-drift.mjs`, `git diff --check` y
  vista Documentos en `en`/`zh` con el error de biblioteca en modo web
  («The document library could not be read…» / «无法读取文档库…»), sin cadenas
  españolas. Sin commit.

### Skill `mobile` (diff sin commitear)

- Nueva skill `.agents/skills/mobile/SKILL.md` para la superficie Android: SAF,
  progreso `.txt`, `delete_page`/`rename_page`, botón «Mostrar respuesta»,
  ediciones revertidas y compatibilidad API 33+ (Android 13). Registra los
  hallazgos de la sesión de depuración con `adb`: MIME `application/json` al crear
  progreso vía SAF, `canonicalize("")` en `delete_page`, y `busy` que descarta taps
  de revelar. No cambia código de la app.
- Actualizadas `mantenimiento-skills` (lista 14 skills) y
  `mantenimiento-skills/references/SINCRONIZACION.md` (fila Mobile y lista de 14).
  Sin commit.

### Fase C1/C3 — Android SAF (diff sin commitear)

- `src-tauri/src/lib.rs`: `progress_file_mime_type()` elige `text/plain` para progreso
  `.txt` y `application/json` para `decks.json`, de modo que SAF ya no añade `.json` a
  `review-ring.txt`, `reviews/AAAA/MM.txt`, `focus-stats.txt` ni `pomodoro-state.txt`.
  Test `progress_files_use_mime_matching_their_extension`.
- `delete_page` y `rename_page` son `async` y delegan a `active_storage()` en SAF
  mediante `note_ops_delegate_to_storage()`; se mantiene la ruta local anterior.
  `src/store/vault.ts:deletePage` reinserta la nota y sus revisiones si el IPC falla;
  test en `src/store/vault.test.ts`.
- `Estructure` (§13.1 y encabezado) y skill `mobile` actualizados. Verificación:
  `cargo test --lib` 164/164, `npx vitest run src/store/vault.test.ts` 14/14,
  `npx tsc --noEmit`, `node scripts/check-doc-drift.mjs`, `git diff --check`. Sin commit.

### Fase C4 — «Mostrar respuesta» durante la persistencia (diff sin commitear)

- Nuevo `src/mobile/review-actions.ts` con `isReviewActionBlockedByBusy()`: con
  `busy=true` solo se bloquean las acciones que escriben; `menu`, `close-sidebar` y
  `reveal` siguen respondiendo. `bindEvents()` usa ese helper y `reveal()` ya no mira
  `busy` ni `historyActionInFlight` (revelar es visual, sin I/O). `rate()` mantiene
  `busy` hasta terminar `savePage` + `reviewProgress.record()`.
- Test `src/mobile/review-actions.test.ts`: cubre el gate y el cableado del handler y
  del botón. `Estructure` §14 y §18 actualizados.
- Verificación: `npx tsc --noEmit`, `npm test` 1042/1042 en 127 archivos,
  `node scripts/check-doc-drift.mjs`, `git diff --check`. Sin commit; el APK no se
  recompila hasta C9.

### Fase C5 — ediciones que parecen revertirse (diff sin commitear)

- Reproducción: `src/mobile/disk-sync.test.ts` fallaba en el código original porque
  `syncFromDiskIfIdle()` no bloqueaba la recarga con el editor de nota (`pageSheet`)
  abierto ni con guardados diferidos/IPC en vuelo, y `closePageEditor()` no vaciaba
  esos guardados. `applySnapshot()` → `replaceVault()` descarta los guardados
  pendientes, de ahí la apariencia de reversión al volver de otra app.
- Arreglo: `VaultStore.hasPendingWork()` expone `pendingSaves`/`pendingFileOperations`;
  `syncFromDiskIfIdle()` usa ese guard y `!refs.pageSheet.hidden`, y `closePageEditor()`
  llama a `flushPendingFileOperations()`. El guardado explícito del editor ya usa
  `savePage(page, true)` antes de cerrar, y `write_file_truncating` ya trunca y
  actualiza el índice SAF (cubierto por `write_truncating_file_replaces_longer_content_exactly`).
- Verificación: `npm test` 1048/1048 en 128 archivos, `npx tsc --noEmit`,
  `node scripts/check-doc-drift.mjs`, `git diff --check`. Sin commit; sin APK nuevo
  hasta C9.

### Fase C6 — purga legacy segura (diff sin commitear)

- Reproducción: test `purge_deletion_list_preserves_current_monthly_review_stats` fallaba
  con el código original: `LEGACY_REVIEWS_SHARD_DIR` (`progress/reviews`) estaba en la
  lista de borrados y `FsStorage::delete_progress_path()` hacía `remove_dir_all`,
  eliminando `progress/reviews/2026/12.txt`.
- Arreglo: `legacy_purge_deletion_paths()` solo devuelve los cuatro archivos legacy
  declarados (`reviews.json`, `reviews-orphans.json`, `review-log-backup.json`,
  `reviews-index.bin`); `purge()` delega en `delete_legacy_progress_files()`, extraído
  para testear sin `AppHandle`. El directorio `reviews/` queda intacto. No se ejecutó
  la purga en la bóveda del móvil.
- Verificación: `cargo test --manifest-path src-tauri/Cargo.toml --lib` 165/165 (1
  ignorado), `cargo fmt --check`, `git diff --check`. Sin commit; sin APK nuevo hasta C9.

### Fase C7 — compatibilidad Android 13+ (API 33), revisión estática

- `src-tauri/tauri.conf.json → bundle.android.minSdkVersion = 33` y
  `src-tauri/gen/android/app/build.gradle.kts → minSdk = 33` (`compileSdk`/`targetSdk` 37).
- `MainActivity.kt` generado conserva el marcador `SinNotasSafeArea v2` del parche
  `scripts/patch-android-safe-area.mjs`; las API posteriores a 33 van por AndroidX
  (`ViewCompat`, `WindowInsetsCompat`, `enableEdgeToEdge`) o están protegidas por
  `WebViewFeature.isFeatureSupported(DOCUMENT_START_SCRIPT)`. No hay
  `OnBackInvokedCallback` ni `android:enableOnBackInvokedCallback`: se mantiene el
  botón Atrás por defecto (la sidebar ya usa `pushState`/`popstate` para cerrarse).
- `src/mobile/android-safe-area.test.ts` añade 2 pruebas sobre el script del parche;
  `npm test` 1050/1050 en 128 archivos, `npx tsc --noEmit`, `git diff --check`.
  Quedan para el lote final del usuario: probar en API 33 real/emulador y comprobar
  que el permiso SAF persiste tras reiniciar. Sin commit; sin APK nuevo hasta C9.

### Cierre C8/C9 — verificación y APK final (diff sin commitear)

- C8: índice `Estructure`, skill `mobile` y `mantenimiento-skills`/`SINCRONIZACION.md`
  sincronizados con C1–C7; `node scripts/check-doc-drift.mjs` y `git diff --check` en verde.
  Queda la decisión de commit (no autorizado; todo documentado como «sin commit»).
- C9: `npx tsc --noEmit` limpio; `npm test` 1050/1050 en 128 archivos;
  `cargo test --manifest-path src-tauri/Cargo.toml --lib` 165/165 (1 ignorado);
  `npm run build` OK; build Android final con C1–C8 OK.
- APK final: `/home/alonso/Descargas/sinnotas-debug.apk`, SHA256
  `7c58320cf38e9e8c1b22f0460a3e23ef1aaedc2bf763b063a980b7f9bf4b8dd6`, 153 MB, arm64-v8a,
  debug (minSdk 33). Sustituye al de 18:55. `adb devices` sin dispositivo:
  instalación, matriz de repaso/edición, `logcat` y marcado `COMPLETADO` quedan en manos
  del usuario.

### Hallazgo en verificación móvil (C3): dependencia `documentfile` (diff sin commitear)

- `adb logcat` en API 33 mostró varias veces
  `E Tauri/Console: No se pudo delete markdown file mediante Tauri: Failed resolution of:
  Landroidx/documentfile/provider/DocumentFile;` al borrar notas. La delegación SAF de C3
  funciona (ya no aparece `El vault activo no está disponible.`), pero
  `tauri-plugin-android-fs` 2.0.1 usa `DocumentFile` y su `build.gradle.kts` no declara
  `androidx.documentfile:documentfile`.
- Arreglo persistente: nuevo `scripts/patch-android-documentfile.mjs`, llamado por
  `npm run android:patch` después del parche de safe area (mismo hook que usa CI).
  Añade `implementation("androidx.documentfile:documentfile:1.0.1")` al bloque
  `dependencies` del `build.gradle.kts` generado. Test `src/mobile/android-fs-patch.test.ts`.
- Pendiente: recompilar el APK con este parche y repetir borrado/renombrado en el móvil.
