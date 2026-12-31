# Guía de uso de Sin Notas

Esta guía explica cómo usar Sin Notas de principio a fin: desde la primera
bóveda hasta el repaso con FSRS, los mazos, el panel de productividad y la
versión de Android. Está pensada para personas que usan la aplicación, no para
quien la desarrolla. Para la arquitectura y los detalles internos, consulta
[SinNotas.md](SinNotas.md).

> English version: [USER-GUIDE.md](USER-GUIDE.md).

## Índice

1. [Qué es Sin Notas](#qué-es-sin-notas)
2. [Primeros pasos](#primeros-pasos)
3. [La ventana principal](#la-ventana-principal)
4. [El editor de bullets](#el-editor-de-bullets)
5. [Organizar notas](#organizar-notas)
6. [Documentos PDF y bibliografía](#documentos-pdf-y-bibliografía)
7. [Flashcards y repaso](#flashcards-y-repaso)
8. [Mazos y selección de notas](#mazos-y-selección-de-notas)
9. [Panel de productividad y Pomodoro](#panel-de-productividad-y-pomodoro)
10. [Ajustes](#ajustes)
11. [Sin Notas en Android](#sin-notas-en-android)
12. [Datos, copias y sincronización](#datos-copias-y-sincronización)
13. [Privacidad y seguridad](#privacidad-y-seguridad)
14. [Problemas frecuentes](#problemas-frecuentes)

## Qué es Sin Notas

Sin Notas es un outliner local-first: tus notas son archivos Markdown normales
dentro de una carpeta que tú eliges. Encima de esos archivos, la aplicación
añade jerarquía de bullets, enlaces entre notas, tarjetas de repaso con
FSRS-7, un lector de PDF, bibliografía, tablero Kanban y un grafo de
conexiones.

No hay cuenta, nube obligatoria ni base de datos propietaria. Puedes abrir la
bóveda con cualquier editor de texto, hacer copias con tu herramienta favorita
o sincronizarla con el servicio que prefieras.

## Primeros pasos

### Instalar

- **Escritorio:** descarga el instalador de la última release (Windows, Linux o
  macOS) desde GitHub.
- **Android:** descarga el APK y ábrelo con el gestor de archivos del
  dispositivo. Sin Notas no instala APKs por sí mismo. Si ya tienes una versión
  firmada con otra clave, desinstala antes la anterior.

### Elegir la bóveda

Una bóveda es una carpeta con archivos `.md`. En el primer arranque:

1. Pulsa **Seleccionar una carpeta de vault** (escritorio) o **Elegir carpeta**
   (Android).
2. Elige una carpeta vacía para empezar o una carpeta existente con tus notas.
3. Sin Notas recuerda la elección y la abre en los siguientes arranques.

Si la carpeta está vacía, las notas de bienvenida (la bóveda semilla) se crean en
el idioma de la interfaz.

En Android la carpeta se elige con el selector del sistema (SAF). La aplicación
guarda el permiso de lectura y escritura; si el permiso se pierde o la carpeta
se mueve, aparecerá una pantalla para volver a elegirla.

### Crear la primera nota

- **Ctrl/Cmd + K** abre el buscador rápido: escribe un título y pulsa
  **Crear nota** para crear la página.
- También puedes usar el botón **+** de la barra lateral o el menú contextual.
- El título de la página es editable y también define el nombre del archivo.

### Buscar y abrir notas

- Las pestañas de iconos de la barra lateral son **Recientes**, **Fijadas** y
  **Buscar**; **Ctrl/Cmd + K** abre el panel de búsqueda y enfoca el campo.
- El buscador de la barra lateral agrupa los resultados en **Notas** (título),
  **Etiquetas** y **En el contenido**, cada grupo con su contador. Las etiquetas
  muestran cuántas notas las usan; al tocar una se escribe `#etiqueta` en el
  buscador y la búsqueda incremental sigue mostrando sus resultados.
- El panel de búsqueda ocupa el alto disponible y los resultados hacen scroll
  dentro, igual que las listas de Recientes y Fijadas.
- Los resultados aparecen en tandas de 10: **Mostrar más notas** y
  **Mostrar más resultados** añaden los siguientes sin borrar los anteriores.
- Si un fragmento supera cuatro líneas, **Ver bloque completo** lo despliega
  dentro del propio desplegable. Las flechas y **Enter** siguen funcionando y
  **Esc** lo cierra.

Las notas nuevas se guardan automáticamente. Los cambios de texto se escriben
en disco con una pequeña demora para no bloquear la escritura.

### Estructura de la bóveda

```text
<tu carpeta>/
├── *.md                        # tus notas, Markdown plano
├── assets/                     # imágenes y capturas de PDF
└── .sinnotas/
    ├── chronos/                # snapshots (historial de versiones)
    ├── progress/
    │   ├── reviews/AAAA/MM.txt  # contadores anónimos de repaso por mes
    │   └── focus/AAAA/MM.txt    # minutos de enfoque por mes
    └── documents/links.json    # PDFs enlazados
```

El historial de deshacer/rehacer de repasos **no vive en la bóveda**: es caché
local del dispositivo (como el índice de tarjetas y el estado del Pomodoro). Un
`review-ring.txt` o `pomodoro-state.txt` antiguos solo se conservan para
migrarlos una vez.

La carpeta `.sinnotas/` es interna: puedes hacer copia de seguridad de ella,
pero no necesitas editarla a mano.

## La ventana principal

### Barra lateral

- Lista las páginas de la bóveda y permite crear, buscar, renombrar y eliminar.
- Muestra hasta **20 páginas recientes**; si no hay fijadas ni recientes, aparece
  una pista para abrir una nota. Para ver el listado completo de páginas, usa el
  icono **Todas las páginas** del mosaico de navegación.
- El menú contextual de una nota ofrece solo texto: abrir, renombrar, copiar
  enlace `[[...]]`, fijar/desfijar y eliminar. Las notas fijadas aparecen arriba
  y siguen fijadas al cerrar y reabrir la app: se guardan como `pinned:: true` y
  `pinned-at::` en el frontmatter del archivo `.md`.
- **Ctrl/Cmd + B** la colapsa o la expande.
- En escritorio puedes arrastrar su borde para cambiar el ancho.
- El menú contextual de una nota ofrece renombrar, eliminar, abrir historial y
  otras acciones.

### Barra superior

Muestra la miga de pan de la nota abierta, el historial de navegación
(atrás/adelante), la barra de búsqueda, el temporizador Pomodoro compacto y el
acceso a Ajustes. En Android se adapta a la barra de estado y a la barra de
navegación del sistema.

### Vistas

- **Editor:** el outliner principal.
- **Diarios:** calendario y notas diarias.
- **Flashcards:** repaso y explorador de tarjetas.
- **Grafo:** mapa de conexiones entre notas.
- **Tareas:** tablero Kanban.
- **Todas las páginas:** listado completo con orden y fechas.
- **Bibliografía:** gestor de fuentes.
- **Documentos:** biblioteca y lector de PDF.

Cada vista conserva su estado al cambiar entre ellas.

### Focus

El botón **Focus** de la vista Flashcards oculta la cabecera y el resto de
distracciones para repasar a pantalla completa. Vuelve a pulsarlo para salir.
En Android el editor completo mantiene el mismo comportamiento.

## El editor de bullets

### Escritura básica

- **Enter** divide el bullet en la posición del cursor o crea el siguiente.
- **Shift + Enter** inserta un salto de línea dentro del mismo bullet.
- **Tab** y **Shift + Tab** indentan y desindentan.
- **Ctrl/Cmd + A** selecciona todo el contenido del bullet en el que escribes
  y **Ctrl/Cmd + E** selecciona todos los bullets de la nota.
- Mantén pulsado el botón izquierdo sobre el tirador de un bullet y arrastra
  para moverlo con toda su jerarquía; suelta sobre otro bullet para antes,
  después o dentro de él.
- Selecciona varios bullets con clic y arrastre o con **Shift** y arrastra para
  copiarlos, cortarlos, moverlos o borrarlos en bloque. Si arrastras el tirador
  de uno que ya está seleccionado, se mueve todo el grupo manteniendo el orden.

### Formato

- Selecciona texto y usa el menú de formato: negrita, cursiva, subrayado,
  tachado, resaltado, código y colores.
- El menú contextual del bullet aplica H1–H6 desde **Encabezado / Heading** y
  los quita con **Quitar encabezado**. **Limpiar formato** también quita el
  encabezado.
- **Ctrl/Cmd + B**, **I** y **U** aplican negrita, cursiva y subrayado.
- Los enlaces entre notas se escriben como `[[Título de la nota]]`.
- Las etiquetas `#tema` se muestran como una píldora con el color de acento.

### Comandos de barra

Escribe `/` al principio de un bullet para abrir el menú de comandos. Desde ahí
puedes insertar:

- títulos H1–H6,
- tablas Markdown,
- imágenes,
- tareas,
- tarjetas básicas (`#card`),
- huecos Cloze (`==texto==`) y huecos Cloze individuales (`{{texto}}`, `{{c1::texto}}`, `{{cloze texto}}`),
- oclusiones de imagen.
- consultas y colores.

### Tablas

Las tablas se guardan como Markdown. Haz clic en una celda para seleccionarla:
aparece una barra de herramientas con botones de iniciales (`+F`, `+C`, `↑F`, …)
cuyo tooltip explica la acción. El formato (negrita, cursiva, subrayado, tachado,
código, cloze y quitar formato) se aplica **solo a la celda seleccionada**, no a
toda la tabla. Puedes añadir o quitar filas y columnas, reordenarlas arrastrando
y usar el menú contextual de la celda. El borde de la esquina superior izquierda
usa la misma variante de acento que el resto de celdas; solo la celda seleccionada
se destaca. El resaltado Cloze funciona también dentro de una celda.

### Imágenes

- Pega una imagen desde el portapapeles o insértala desde el menú.
- Se guardan en `assets/` y se referencian desde la nota.
- Formatos: PNG, JPG/JPEG, WebP, SVG, GIF y BMP.
- Puedes ajustar el tamaño y abrir el editor de oclusión desde la imagen.

### Buscar dentro de una nota

**Ctrl/Cmd + F** abre la barra de búsqueda de la nota. **Enter** y
**Shift + Enter** recorren las coincidencias; **Escape** cierra la búsqueda.
Los botones flotantes llevan al inicio o al final de notas largas. La segunda
fila de la barra reemplaza texto: **Reemplazar** cambia la coincidencia actual y
**Todo** las cambia todas; **Aa** distingue mayúsculas y **Palabra** limita a
palabras completas.

Al saltar a una coincidencia, el navegador se mueve para
centrar el rango de la coincidencia, aunque el bullet completo sea mucho más
alto.

### Historial y exportación

- **Historial de versiones** guarda y restaura snapshots de la página.
- **Exportar** descarga la nota actual como texto plano `.txt`.

### Referencias lado a lado

La flecha de la barra superior abre el panel de **Referencias** junto al editor
(en ventanas estrechas pasa arriba de la nota, dentro del mismo scroll): el
grafo de notas conectadas y hasta dos notas de referencia.

- Cada referencia se elige con su buscador.
- Un doble clic (o Enter) sobre un bloque de la referencia lo edita ahí mismo
  con el modelo del editor general: Enter divide el bullet, Tab anida,
  Backspace une y el texto se guarda en la bóveda. El panel sigue visible.
- El ancho del panel se ajusta arrastrando su borde izquierdo (o con las flechas
  cuando el asa tiene el foco) y se recuerda entre sesiones.
- La flecha del grafo lo pliega y lo vuelve a mostrar; la × de la cabecera
  cierra el panel.

## Organizar notas

### Diarios

La vista **Diarios** muestra un calendario. Pulsa un día para crear o abrir su
nota diaria. Los diarios son notas normales: puedes enlazarlas, etiquetarlas y
convertirlas en tarjetas.

### Todas las páginas

Lista todas las notas con título y última modificación; ambas cabeceras permiten
ordenar. Sobre la tabla hay una barra compacta a la izquierda: **Nueva nota**,
**Filtrar por propiedades** y **Columnas** (ocultar/mostrar columnas) junto al
buscador de ancho corto y esquinas suaves. **Nueva nota** crea una nota con las
propiedades del filtro activo, para que siga visible bajo ese filtro.
Para filtrar por propiedades, escribe en el buscador del diálogo: los resultados
se muestran por tandas y **Mostrar más propiedades** amplía la lista.
Cada fila tiene una casilla de selección: con varias marcadas aparecen
**Añadir propiedad (N)**, que aplica una propiedad YAML a todas a la vez, y
**Exportar (N)**, que combina las notas seleccionadas en un único `.txt` (cada
nota conserva su título). Con menos de 100 notas seleccionadas se abre antes un
diálogo en varias columnas para reordenarlas arrastrando (soltar sobre otra las
intercambia; con **Shift** se coloca debajo); con 100 o más se exporta en orden
alfabético. El botón muestra el progreso de la precarga («Exportando… N/M») y
procesa por lotes, así que una bóveda de miles de notas no bloquea la interfaz.

El menú contextual de una fila permite **Convertir en plantilla** (la nota se
mueve a `templates/` y la fila muestra una **P**), **Colección de plantilla…**
(propiedad `template-collection` del frontmatter) y **Dejar de ser plantilla**
(la devuelve a la raíz de notas). Las plantillas se insertan desde el editor con
**Insertar plantilla**: en el menú de texto, escribiendo `/`, o con el atajo
**Alt+P** (configurable en Ajustes › Atajos). Al elegir una se clona su árbol de
bullets conservando la jerarquía.

También puedes insertar **callouts** (cajas con icono, título y color) desde el
menú de texto: **Insertar › Insertar callout** o con el atajo **Alt+K**
(configurable). El selector lista los tipos integrados y los que crees tú: elige
uno para aplicarlo al bullet actual o crea uno nuevo con nombre, icono vectorial
y color. Los callouts creados se pueden borrar desde el propio selector; los
integrados no. Para quitarlo de un bullet, abre el selector y usa **Quitar
callout**.
Para añadir una columna YAML, pulsa **+**, elige la propiedad y su tipo
(**Texto** o **Checklist (sí/no)**; la checklist se edita con una casilla).
Edita los valores desde las celdas; se guardan en el frontmatter de cada nota.
Las columnas de propiedad creadas también se pueden ordenar alfabéticamente
pulsando su cabecera: el ciclo es apagado → A→Z → Z→A → apagado, y las páginas
sin valor quedan al final. El menú **Columnas** oculta o muestra también las
propiedades activas sin borrarlas; la **×** de la cabecera sí elimina la columna
de la vista. La columna **Acciones** permite exportar la nota como texto o
eliminarla. El icono de propiedades de cada fila sigue permitiendo editar el
YAML completo. Los filtros admiten grupos anidados: cada grupo decide si se
cumplen **todas** o **alguna** de sus condiciones, y puedes combinarlos. Cada
condición se puede duplicar, reordenar (↑/↓) o quitar, y el operador
**Coincide con (regex)** valida el patrón y muestra el error junto al campo si
no es válido.

El diálogo se abre con el botón del embudo y tiene una barra lateral con
**Vistas** y **Filtros guardados**:

- Los cambios se editan en un borrador: **Aplicar** los confirma en la tabla y
  **Cancelar** (o clic fuera / Escape) los descarta; **Descartar cambios**
  revierte el borrador al estado de apertura sin cerrar el diálogo.
- **Guardar filtro** conserva la combinación actual como un filtro con nombre
  independiente de cualquier vista; puedes cargarlo o borrarlo desde la lista.
- **Guardar vista** actualiza la vista cargada y **Guardar como nueva** crea una
  vista; ambas recuerdan sus condiciones y los filtros guardados que incluyen.
- Si editas un filtro guardado que usan varias vistas, se pregunta si aplicar
  los cambios a **todas las vistas** (actualiza el filtro compartido) o
  **solo a la vista actual** (copia las condiciones a esa vista y no toca el
  filtro compartido).

Filtros, vistas y columnas quedan guardados en la configuración local de la
vista.

### Grafo y mapa conceptual

- El grafo dibuja las conexiones producidas por los wikilinks.
- Haz clic en un nodo para previsualizar su contenido, arrástralo para moverlo y
  haz doble clic para restablecer la vista.
- La rueda hace zoom y el botón derecho o central permite desplazar el lienzo.
- Desde una nota puedes abrir el **mapa conceptual**, que convierte sus bullets
  en un diagrama navegable.
- En los ajustes del grafo puedes crear grupos de color por texto del título y
  ajustar las fuerzas de la simulación.

### Kanban

La vista **Tareas** tiene columnas de pendientes, en curso y completadas.
Arrastra las tarjetas entre columnas para cambiar su estado. Puedes ocultar las
completadas y añadir tareas a la nota diaria.

## Documentos PDF y bibliografía

### Documentos

- La biblioteca lista los PDFs del vault y los abre con el lector nativo.
- Puedes enlazar un PDF externo sin copiarlo o importarlo a `assets/pdfs/`.
- El texto es seleccionable: cópialo o insértalo como bullet en la nota activa.
- El modo dividido muestra el PDF y la nota en paralelo; arrastra el separador
  para ajustar el espacio y haz doble clic para restablecerlo.
- Arrastra un rectángulo sobre una página para guardar una captura en
  `assets/pdf-captures/`, insertarla en la nota o abrir el editor de oclusión.

### Bibliografía

- Cada recurso usa propiedades `bib-*` en el frontmatter de una nota.
- El estado de consulta **Revisando** sirve para libros, vídeos y cualquier otro
  tipo de recurso; no implica necesariamente leer texto.
- Puedes guardar portadas locales o remotas validadas.
- Las notas hijas se enlazan con wikilinks saneados.
- El botón **Añadir recurso** busca por DOI, ISBN-10/13 o palabras clave.

## Flashcards y repaso

### Crear tarjetas

Una tarjeta nace de un bullet. Hay tres tipos principales:

1. **Básica con `#card`:** el bullet se convierte en tarjeta; la respuesta son los
   bullets hijos (o, si no los hay, un enlace a la página). El separador `::` ya
   no crea tarjetas: se usa solo para propiedades (`clave:: valor`).
2. **Cloze:** el texto resaltado con `==...==` se oculta y se pregunta, con todos
   sus huecos juntos en una sola tarjeta por bullet. Cada `{{texto}}` (también
   `{{c1::texto}}` o `{{cloze texto}}`) genera su propia tarjeta: se oculta solo
   esa eliminación y las demás se muestran reveladas. Si un bullet mezcla ambos,
   manda `==...==` y sigue siendo una única tarjeta.
3. **Oclusión de imagen:** inserta una imagen y dibuja zonas rectangulares,
   elípticas o poligonales para ocultar partes. Cada zona puede tener una pista.
   Arrastra desde fuera de la imagen (o, con la herramienta **Seleccionar**,
   desde cualquier punto del lienzo) para elegir varias zonas a la vez. Un
   clic fija el ancla, **Shift + clic** selecciona el rango consecutivo y
   **Ctrl + clic** alterna una zona suelta; también están **Ctrl+A** para todas
   y **G** para agrupar. Pulsa **Agrupar selección**
   para que se pregunten juntas como una sola tarjeta (pulsa **Desagrupar** para
   separarlas). En **Modo** puedes elegir *ocultar uno, pedir uno* o *ocultar
   todos, pedir uno* (equivalente a *Hide One / Hide All, Guess One*).

También puedes usar los atajos **Alt + R** (crear tarjeta básica),
**Alt + C** (hueco cloze), **Alt + Mayús + C** (huecos cloze individuales) y
**Alt + T** (quitar marcadores) con el cursor en un bullet o con
varios bullets seleccionados; si hay selección, se marca el bullet de mayor
jerarquía. Si no hay selección, se usa el bullet con el foco (o el último cursor),
así que el atajo actúa sobre el bullet en el que estás escribiendo. `Shift + Tab`
desangra de forma fiable aunque el teclado envíe la combinación como
`ISO_Left_Tab`. Todos estos atajos aparecen en el grupo **Flashcards** del diálogo de
atajos. No se añade `#card` a un bullet que ya genera tarjeta con `==…==`,
`{{…}}` o una oclusión: el aviso distingue ese caso de un bullet vacío.

También puedes seleccionar varios bullets y usar **Crear tarjeta básica** o
**Convertir en flashcard** desde el menú contextual. En el submenú **Flashcards**
del menú de texto tienes **Hueco Cloze (==...==)** (una tarjeta con todos los
huecos) y **Huecos Cloze individuales ({{...}})** (una tarjeta por eliminación).
Para quitar los marcadores sin borrar el contenido, usa **Eliminar flashcard**.

### Tipos de tarjeta

- **Básica:** pregunta y respuesta.
- **Cloze:** uno o varios huecos dentro de un texto.
- **Oclusión:** zonas de una imagen que se revelan al responder.

### FSRS-7

FSRS calcula cuándo conviene volver a ver cada tarjeta según tu historial. Cada
repaso guarda:

- **Estabilidad:** cuánto dura el recuerdo.
- **Dificultad:** lo difícil que es para ti.
- **Fecha de vencimiento:** cuándo toca repasar.
- **Historial:** última revisión, número de repasos y estado de aprendizaje.

Las tarjetas nuevas pasan por pasos cortos de aprendizaje (por defecto 1 y 10
minutos) antes de entrar en el ciclo de repaso. Así se evitan intervalos
iniciales engañosos.

Puedes limitar la carga diaria con **Nuevas por día** y **Máximo de repasos por
día** en Ajustes › Flashcards (0 = sin límite). Se aplica al mazo activo, o a
«Todos» si no hay ninguno, y descuenta las tarjetas ya vistas hoy.

Las **sanguijuelas** son tarjetas que fallan una y otra vez. Al llegar al umbral
(8 lapsos por defecto, configurable) la nota se marca con `leech: true`, se avisa
y la tarjeta sigue en la cola con un indicador visible en el explorador y al
repasar. **Reactivar** (o quitar la propiedad de la nota) elimina la marca.

### Sesión de repaso

1. Entra en **Flashcards**.
2. Pulsa **Mostrar respuesta** (o la barra espaciadora).
3. Califica con **Otra vez**, **Difícil**, **Bien** o **Fácil**.
4. La tarjeta se reprograma y aparece la siguiente.

Las tarjetas aparecen **cuando su vencimiento ya pasó o es justo ahora**, con
precisión de minutos (no por día): una tarjeta programada dentro de 2 o 5
minutos no aparece hasta ese momento. Si una calificación la pospone (por
ejemplo «Otra vez» con paso de 1 minuto), no vuelve a la cola hasta que pase
ese tiempo; en escritorio y en móvil se rechequea automáticamente cada 30
segundos. Las tarjetas nuevas pasan por pasos cortos de aprendizaje (por
defecto 1 y 10 minutos) antes de entrar en el ciclo de repaso, por lo que su
primer vencimiento es exacto.

Puedes deshacer y rehacer el último repaso con los botones de la cabecera o con
los atajos configurados. El contador y el anillo de progreso muestran cuántas
tarjetas quedan en la sesión.

Durante la sesión puedes pulsar **Editar tarjeta** (o **Editar oclusión** en una
tarjeta de imagen). En una básica se editan pregunta y respuesta; en una cloze se
abre un minieditor con el bullet de la tarjeta y sus bullets hijos, respetando la
indentación; en una oclusión se abre el **mismo editor de imagen nativo** que al
hacer clic en una imagen del editor. Al guardar se conservan las propiedades FSRS
y la tarjeta sigue en su posición de la cola. En las oclusiones la imagen se
adapta al ancho disponible de la tarjeta sin estirar las imágenes pequeñas, y al
revelar la respuesta no queda ningún separador vacío. Si la tarjeta cuelga de un
bullet padre, su texto se muestra como contexto truncado a 10 palabras junto al
nombre de la nota contenedora; la tarjeta crece con su contenido y solo hay una
barra de desplazamiento para toda la vista.

### Atajos de repaso

Los atajos de teclado se configuran en **Ajustes › Flashcards › Repaso**. Por
defecto:

- **Espacio:** mostrar respuesta.
- **1 / 2 / 3 / 4:** Otra vez, Difícil, Bien, Fácil.
- **Ctrl/Cmd + Z:** deshacer el último repaso.
- **Ctrl/Cmd + Y:** rehacer.

También puedes usar un mando desde **Ajustes › Flashcards › Repaso › Gamepad**.

### Modo Aprendizaje

El modo Aprendizaje (en la vista móvil y en la cabecera de repaso) incluye
tarjetas que todavía no vencen y no guarda el progreso FSRS. Es útil para
practicar sin alterar la programación.

### Listado de tarjetas

La pestaña **Listado** lista todas las tarjetas en una tabla de una fila por
tarjeta, con búsqueda, filtros por estado (nueva, en aprendizaje, joven,
madura, suspendida), suspensión, sanguijuela y vencimiento, y paginación. Los
filtros se combinan en grupos anidados con conector AND/OR. La cabecera ordena
al hacer clic y sus columnas se redimensionan arrastrando el borde (o con las
flechas cuando el asa tiene el foco). Al hacer clic en una tarjeta se abre su
menú contextual: abrir la nota, ver las flashcards en su nota, editarla (en las
de imagen abre el editor de oclusiones), suspenderla o reactivarla, y
eliminarla. Con **Ctrl/Cmd** o **Shift** se seleccionan varias y el menú ofrece
suspender, reactivar y eliminar en lote.

### Estadísticas y progreso

- **Actividad:** serpiente anual de los repasos: una fila por mes, un cuadrito por día y curvas que unen los extremos de cada fila. Mantiene los cinco niveles de intensidad; el 29 de febrero de los años bisiestos lleva un borde de acento y su aviso lo identifica. Al pasar el ratón por un cuadrito se ve su fecha y número de repasos.
- **Pomodoro:** tiempo de enfoque registrado.

Puedes borrar las estadísticas de repaso desde **Ajustes › Avanzado ›
Mantenimiento** sin borrar las tarjetas.

## Mazos y selección de notas

### Mazos jerárquicos

Usa `→` en el título de una nota para crear una jerarquía. Por ejemplo:

```text
Salud mental
Salud mental → Ansiedad
Salud mental → Ansiedad → Tema 1
```

En el selector de notas, marcar un mazo padre incluye todas sus notas hijas. El
buscador no cambia la selección y el estado del borrador se conserva mientras
navegas entre páginas.

### Mazos personalizados

- **Ajustes › Flashcards › General › Mis mazos** permite crear, editar,
  duplicar la selección y eliminar mazos.
- Un mazo guarda una lista explícita de notas; una nota puede estar en varios
  mazos.
- Solo hay un mazo activo a la vez. Los mazos se guardan en la bóveda y se
  sincronizan; el mazo activo es una preferencia del dispositivo.
- El selector de mazos de la cabecera de Flashcards cambia el mazo activo sin
  abrir Ajustes.

### Notas con tarjetas

El árbol del creador de mazos muestra solo las notas que tienen al menos una
tarjeta. Si creas una tarjeta nueva, la nota aparece automáticamente en cuanto
abres Ajustes › Flashcards; no hace falta reiniciar la aplicación. El selector
actualiza su caché reescaneando únicamente las notas modificadas.

## Panel de productividad y Pomodoro

En escritorio, el Panel de productividad es una **sección independiente** con un
botón propio en la barra lateral (icono de rayo, agrupado con **Flashcards**,
**Bibliografía** y **Tareas**; **Ajustes** va justo debajo, ambos al fondo del riel), con dos bloques:

- **Pomodoro:** temporizador de enfoque y descansos, con inicio, reinicio,
  descanso corto y descanso largo. El reloj muestra `MM:SS` y solo añade las
  horas cuando la fase dura una hora o más; la etiqueta usa el nombre completo
  de la fase («Descanso corto» o «Descanso largo»).
- **Actividad:** mapa de calor de repasos y minutos de enfoque del día.

El panel no está dentro de Flashcards; se abre desde su botón de sección. En modo
focus el panel sigue disponible y se desplaza si no cabe. El botón **Ver
estadísticas** de su cabecera abre directamente **Ajustes › Enfoque ›
Estadísticas**.

Los ajustes de Pomodoro (duraciones, sesiones antes del descanso largo,
contador progresivo, sonido, iluminación de la barra superior y visibilidad de
la pastilla) están en **Ajustes › Enfoque › Pomodoro**. En ese panel, **Guardar
el progreso de enfoque** decide cuándo se escriben los segundos de una fase de
enfoque:

- **Solo al completar la etapa** (predeterminado): los segundos se guardan solo
  cuando la fase termina de forma natural, junto con la sesión completada. Al
  pausar se conservan en memoria; si saltas, reinicias o cierras la app antes de
  terminar, ese foco parcial no se guarda.
- **Continuo (al pausar)**: modo heredado; los segundos se escriben también al
  pausar.

El ajuste es local a la instalación y se aplica igual en Desktop y en Mobile. En
**Ajustes › Enfoque › Estadísticas** se acumulan los minutos de enfoque y se
muestran las rachas, los días y meses con más repasos y la franja horaria más
activa, calculados desde `.sinnotas/progress/reviews/AAAA/MM.txt`. Los minutos de enfoque se registran en `.sinnotas/progress/focus/YYYY/MM.txt` y se muestran por día, semana, mes y año.

## Ajustes

### Apariencia

- **Ancho de página:** porcentaje del ancho disponible (50–100 %, por defecto
  100 %). No es un valor fijo en píxeles: Editor, Diarios y Todas las páginas
  crecen con la ventana; el selector es proporcional al ancho de la interfaz.
- **Idioma de la interfaz:** automático (según el sistema), español, inglés, chino, coreano o hindi.
- **Tema:** claro u oscuro.
- **Color de interfaz:** once acentos.
- **Tipografía:** Sans, Serif, Mono, Dyslexic o una fuente instalada.
- **Tamaño de texto:** interfaz, editor, títulos y tarjetas por separado.

### Flashcards

- **General:** mazo activo, creación y edición de mazos, notas del mazo.
- **Repaso:** orden de las tarjetas, FSRS (retención, intervalo máximo, pasos y
  parámetros), recálculo de vencimientos, atajos de teclado y mando.
### Consultas `{{query ...}}`

Escribe `{{query ...}}` en un bullet para listar notas que coincidan: texto
libre (título o contenido), `link:Título`, `tag:etiqueta` o `prop:clave=valor`
(también `prop:clave` para las que tienen la propiedad no vacía). Mientras
escribes dentro de la consulta aparece un menú con propiedades, valores y
títulos; tiene su propio cuadro de búsqueda y muestra como máximo 8
sugerencias. Un bloque recién creado no vuelca toda la bóveda: muestra una guía
con **Título / Propiedad / Enlace**. Los resultados se amplían con
**Mostrar más**.

### Límites en bóvedas grandes

- Las consultas `{{query ...}}` muestran como máximo 10 resultados; **Mostrar más** amplía la lista.
- Los retroenlaces y el historial de snapshots se muestran de 50 en 50 con un botón **Mostrar más**.
- La demo web guarda el diario de repasos con un tope de 4 MB (localStorage); el escritorio usa shards por mes y no tiene ese límite.

### Enfoque

- **Pomodoro:** duraciones y comportamiento del temporizador, sonido e iluminación, y cuándo guardar el foco (solo al completar o continuo al pausar).
- **Estadísticas:** minutos de enfoque acumulados, rachas, días y meses con más repasos y franja horaria.

### Atajos

- Puedes cambiar los atajos principales desde esta pestaña: pulsa la combinación
  que quieras asignar junto a la acción y se guarda de inmediato.
- Si la combinación ya la usa otra acción (o una reservada, como Copiar/Pegar),
  se rechaza con un aviso; el botón ↺ restablece el valor original.
- El diálogo **Atajos de teclado** muestra siempre las combinaciones vigentes.
  Las teclas de calificación de repaso se configuran en **Flashcards › Repaso**.

### Acerca de

- Muestra la versión del programa (tomada de `package.json`), para qué sirve
  SinNotas, al creador (**Wulflo**, Alonso) y la licencia **MIT**.

### Datos de repaso

Los tres botones están juntos y explicados: **Borrar estadísticas de repaso** borra solo las estadísticas de repaso (no el historial/ring de deshacer-rehacer, no Pomodoro, no FSRS); **Borrar historial de repasos (logs)** borra estadísticas + ring por ámbito sin backup (no Pomodoro, no FSRS); **Borrar logs de minutos de enfoque** abre un diálogo con **Ámbito**: todos los años, solo años anteriores (conserva el año presente) o solo el año actual.

### Guardado

- Lista las notas con snapshots activos.
- Muestra cuántas versiones guardan y permite abrir el historial.
- Las copias viven en `.sinnotas/chronos/` y caducan según el periodo
  configurado.

### Avanzado

Al principio de esta sección hay un enlace a esta guía de uso.

- **Actualizaciones:** solo consulta GitHub cuando pulsas el botón. En
  escritorio el paquete se verifica con la firma del actualizador. En Android
  esta sección no se muestra: el APK se instala manualmente.
- **Repaso:** estadísticas (contadores de hoy, totales y minutos de enfoque),
  propiedades FSRS de las tarjetas (borrado por lotes, de todas o de una sola),
  borrado centralizado de flashcards (con selector paginado de notas o mazos e
  historial de repasos). Estas acciones no cambian el texto de las notas.
- **Mantenimiento:** borrar propiedades de bullets, eliminar imágenes no usadas,
  borrar caché, limpiar rutas obsoletas de `.sinnotas`, borrar estadísticas de
  repaso, borrar snapshots y recargar la aplicación.
- **Flashcards:** quitar los marcadores de tarjeta de todo el vault sin borrar el
  contenido.
- Todos los textos de esta sección están traducidos al inglés y al chino; la
  preferencia se elige en **Apariencia › Idioma de la interfaz**.

## Sin Notas en Android

La APK abre en la experiencia de repaso: pregunta, respuesta, oclusiones,
edición del bloque activo y calificación FSRS. Desde ahí puedes abrir el editor
completo para acceder a diarios, Kanban, grafo, PDF y bibliografía.

### Elegir y conservar la bóveda

- La primera vez se abre el selector de carpetas del sistema.
- Sin Notas conserva el permiso entre arranques.
- **Cambiar bóveda** vuelve a abrir el selector.
- Si se pierde el permiso, aparece una pantalla para elegir la carpeta otra vez.

### Ajustes y cambio de modo

En la parte inferior de la tarjeta hay un botón **Ajustes** siempre visible,
además de la fila destacada del menú lateral. Desde Ajustes puedes:

- cambiar tema, color de acento, tamaño de texto e idioma;
- abrir **Páginas y editor** para pasar al editor completo;
- cambiar de bóveda, actualizar tarjetas y recargar la aplicación.

Para volver al modo repaso desde el editor completo usa el botón **Volver al
repaso** de la interfaz de escritorio.

### Diferencias con escritorio

- El actualizador de Android descarga el APK desde GitHub y lo guarda en
  `Descargas/SinNotas/`; la instalación sigue siendo manual.
- El panel de productividad (Pomodoro, actividad y progreso) se oculta en el
  editor completo de Android para dejar espacio a las notas.
- La barra de estado y la barra de navegación se respetan mediante el puente de
  safe area.

### Actualizar el APK

1. En **Ajustes → Actualizaciones**, pulsa **Buscar actualizaciones**.
2. Pulsa **Descargar APK**. El archivo se guarda en `Descargas/SinNotas/`.
3. Abre el APK con el gestor de archivos.
4. Acepta la instalación del sistema.

Sin Notas descarga el APK, pero no lo instala por sí mismo: el instalador del
sistema siempre pide confirmación.

## Datos, copias y sincronización

- Tus notas son archivos `.md`. Copia la carpeta completa para respaldar la
  bóveda.
- La caché interna de metadatos acelera el arranque y se reconstruye si falta;
  vive en el directorio de datos de la app, fuera de la bóveda. Las cachés
  antiguas de la bóveda se trasladan automáticamente al abrirla.
- Para sincronizar entre dispositivos, usa cualquier servicio que sincronice
  archivos. Evita editar la misma nota en dos dispositivos a la vez.
- Los mazos, snapshots, estadísticas de repaso y enlaces de documentos viven
  en `.sinnotas/` dentro de la bóveda; el ring de deshacer/rehacer es caché
  local del dispositivo.
- Las estadísticas de repaso se guardan por meses en `reviews/AAAA/MM.txt`
  (texto plano; solo se reescribe el mes presente).

## Privacidad y seguridad

- Sin Notas no envía telemetría ni crea cuentas.
- La red solo se usa cuando pides una actualización, una búsqueda de bibliografía
  o abres un enlace externo.
- El contenido pegado se sanea: solo sobreviven formatos seguros.
- El HTML de las tarjetas se escapa y se sanea con DOMPurify antes de mostrarse.
- Las rutas de archivos se validan contra la bóveda activa.
- Consulta [PRIVACY_POLICY.md](../PRIVACY_POLICY.md) para la política completa.

## Problemas frecuentes

**No aparece una tarjeta nueva en el creador de mazos.**
Abre **Ajustes › Flashcards** después de crearla. La lista se resincroniza
automáticamente reescaneando solo las notas modificadas. Si sigue sin aparecer,
pulsa **Sincronizar cambios de la bóveda** (↻) en la cabecera de Flashcards. Sincroniza la bóveda y **reconstruye la cola sin duplicar pendientes**; **no reinicia FSRS** ni `due-date`, `last-reviewed`, `interval-days`, `card-s`, `card-d`, diario. No `appendDueCards` durante sync. El contador muestra pendientes sin inflar `reviewCards`; `Today`/repasos hechos va aparte.

**Una nota no muestra tarjetas.**
Comprueba que el bullet tenga `#card`, un resaltado `==...==`, huecos Cloze
`{{...}}` o una oclusión de imagen, y que la nota esté incluida en el mazo activo.
Recuerda que un mazo vacío significa "ninguna nota", no "todas".

**El APK no se actualiza desde la app.**
Es intencional: el actualizador está oculto en Android. Descarga el APK de la
última release e instálalo manualmente.

**No veo el panel de productividad.**
En escritorio, pulsa el botón **Panel de productividad** (icono de rayo)
justo encima de Ajustes, al fondo del riel. En el editor completo de Android
está oculto por diseño.

**La bóveda de Android no abre.**
Vuelve a elegir la carpeta desde la pantalla de inicio o desde **Ajustes ›
Cambiar bóveda** para renovar el permiso SAF.

**Los cambios externos no aparecen.**
Sin Notas vigila la bóveda y aplica los cambios incrementales. Si un cambio no
se refleja, pulsa **Recargar aplicación** en Ajustes.

---

Volver al [README](../README.md) · Guía técnica: [SinNotas.md](SinNotas.md) ·
Versión en inglés: [USER-GUIDE.md](USER-GUIDE.md)

### Filtro global de notas y simulación

En Ajustes › Repaso puedes decidir qué notas entran al repaso con independencia del mazo: «Todas las notas», «Solo la lista blanca» o «Todas menos la lista negra». La lista se marca tocando cada nota (sin marcar → blanca → negra); la lista negra gana si una nota está en las dos.

Junto a la retención, el botón «Simular» estima los repasos del año, el pico de pendientes y cuántos días superarías tu límite diario.
