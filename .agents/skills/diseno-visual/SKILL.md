---
name: Diseño visual
description: Criticar y corregir el diseño visual de SinNotas para hacerlo más moderno y práctico —espaciado, jerarquía, densidad, alineación, contraste, scroll duplicado, fondos de sección y uso del espacio— con evidencia de la UI real; usar cuando el usuario pida revisar/mejorar la estética de una vista, sidebar, modal o panel, o diga que algo se ve viejo, apretado, desaprovechado, incómodo o que hay dos barras de scroll. Cubre también selects nativos, entradas de fecha, botones demasiado pequeños o con tipografía desigual, campos fantasma por `hidden` y píldoras que pierden bordes. No sustituye a `traducciones-ui` (textos).
---

# Diseño visual — crítica y corrección

Propósito: pasar de «se ve raro» a una crítica concreta y a un diff pequeño que mejore la interfaz **sin romper temas, tamaños táctiles ni comportamiento**. Esta skill **revisa y reporta**; solo cambia código de aplicación si el usuario lo pide explícitamente.

> **Origen:** creada el 2026-11-26 a petición del usuario, durante la revisión del espaciado de la sidebar izquierda. Complementa `traducciones-ui` (es/en/zh); absorbió la antigua skill `estilo-ui` (controles, fechas y foco) como `references/CONTROLES.md`.
>
> **Controles y estados:** el checklist de selects, fechas, botones, toolbars, foco, `hidden` y tokens vive en [`references/CONTROLES.md`](references/CONTROLES.md).

## 1. Reglas críticas (leer primero)

1. **Criticar con evidencia:** abre la vista en el navegador integrado (skill `browser`) o toma el DOM con `evaluate`; describe qué mide (px, gap, scrollHeight) antes de proponer. Nada de juicios sin captura o número.
2. **La intuición no basta:** una queja de «poco espacio» puede ser `overflow:hidden`, `max-height` fijo, `fit-content` sobreestimado o un flex-item que se comprime. Identifica la causa antes de tocar CSS.
3. **Cambio mínimo y reversible:** toca solo el selector implicado. Prefiere una variable `--ls-*` nueva o reutilizada antes que números sueltos repetidos. No «limpies» archivos vecinos.
4. **Un solo sistema de coordenadas:** si un overlay mide la imagen y la máscara mide el contenedor, alinea primero las cajas; no compensar con offsets mágicos.
5. **No romper la plataforma:** revisa `body.mobile-full-editor`, `@container` de la sidebar y ambos modos de tema (`data-theme="light"` y oscuro, que es el predeterminado). Un cambio que solo funciona en tema oscuro no está terminado.
6. **Objetivos táctiles:** botones de al menos 28–44 px; el scroll debe seguir funcionando con rueda y con dedo donde corresponda (`touch-action`).
7. **Si el cambio es visible para el usuario**, aplica también `guia-de-uso` y `traducciones-ui` cuando haya textos o flujos nuevos.
8. **Matriz obligatoria de flashcards:** cualquier cambio en tarjetas, bullets con imagen, tablas o CSS de repaso debe ampliar `src/views/flashcard-image-layout.test.ts` usando `src/views/flashcard-test-matrix.ts`: 3 tipos (`basic #card`, `cloze ==…==`, `oclusión`) × 2 superficies (**Desktop** = `src/desktop.ts` + `style.css`, **Mobile** = `src/mobile/review-app.ts` + `mobile.css`). El formato `Pregunta :: Respuesta` ya no genera tarjeta. No dar por bueno un arreglo que solo se vio en una tarjeta o en una superficie.

## 2. Checklist de revisión

1. **Encuadre:** ¿qué vista y qué superficie (**Desktop**, **Mobile** con editor completo, o **Mobile** de repaso)? ¿Se usa `style.css`, `mobile.css` o ambos?
2. **Medir:** tamaño del contenedor y de sus hijos, `clientHeight` vs `scrollHeight`, `gap`, `padding`, `overflow`, `max-height`, `touch-action`. Anota los valores actuales.
3. **Diagnosticar:** clasifica el problema en densidad (too apretado), jerarquía (todo al mismo nivel), alineación (orígenes distintos), recorte (contenedor que no crece) o distribución (hueco desaprovechado).
4. **Proponer:** una o varias reglas CSS con tokens existentes; si hace falta una variable nueva, defínela en `:root` (`style.css`) y refleja el cambio en `mobile.css` (con su puente de tokens) si ese selector también se usa en Mobile.
5. **Cerrar:** `npx tsc --noEmit`, `npm test`, `git diff --check` y `node scripts/check-doc-drift.mjs`. Actualiza `estructure` y las skills tocadas (procedimiento en `mantenimiento-skills/references/SINCRONIZACION.md`).

## 3. Dónde mirar (referencias)

Los estilos por sección y el registro de decisiones viven en:

| Superficie | Referencia |
| :--- | :--- |
| **Mobile** (`review-app.ts` + `mobile.css`) | [`references/ESTILOS-MOBILE.md`](references/ESTILOS-MOBILE.md) |
| **Desktop** (`desktop.ts` + `style.css` + `index.html`) | [`references/ESTILOS-DESKTOP.md`](references/ESTILOS-DESKTOP.md) |
| Controles compartidos (selects, fechas, foco, `hidden`, tokens) | [`references/CONTROLES.md`](references/CONTROLES.md) |

## 4. Errores frecuentes a evitar

- Subir `max-height` sin dar `overflow:auto`: el contenido sigue recortado.
- Escribir `var(--ls-border)` (token inexistente) en un borde: el navegador lo ignora y la caja queda sin borde; es `--ls-border-color` o `--ls-border-subtle`.
- Copiar estilos del modo review sin reservar el carril de scroll: la barra queda pegada al último campo y el hueco entre cajas parece penalización de padding.
- Fijar alturas de botón en px dentro de cada conjunto: conviven 26/28/32/34 px y el usuario lo percibe como botones «demasiado pequeños». Usar la escala `--ls-control-height-*`.
- Agrandar la caja del botón sin tocar la fuente: los `<button>` no heredan fuente y los glifos siguen en Arial 13,33 px del UA. Usar la regla base `button { font: inherit; font-size: var(--ls-font-size-control) }` y no escribir px sueltos en `.btn-icon`.
- Confiar en el atributo `hidden` cuando la regla propia pone `display:flex`/`block`: la regla de autor gana al `[hidden]` del UA y aparecen campos fantasma. Añadir siempre `<selector>[hidden] { display:none }` (o `!important` como en `.mobile-review [hidden]`) cuando el JS oculte contenedores con `element.hidden = …`. Caso real: `.card-editor-field` y `.card-editor-children` mostraban pregunta/respuesta/texto de tipos de tarjeta que debían estar ocultos.
- Añadir `padding` a un flex-item sin `min-height:0`: el item no se encoge y empuja a los hermanos.
- Medir `offsetX/offsetY` en un contenedor transformado: usar `getBoundingClientRect()` de la imagen pintada.
- Dejar un `<select>` nativo o un color hexadecimal nuevo en un control: ver `references/CONTROLES.md`.
- **Anidar scrolls**: un panel interno con `overflow:auto` dentro de un diálogo que ya se desplaza crea una segunda barra, recorta desplegables y corta menús. Deja un único scroll general en el modal/panel (ver `references/CONTROLES.md` → «Una sola barra de scroll por diálogo/panel»); las listas virtualizadas son la excepción y sus menús van a `body`.
- Añadir texto nuevo sin `data-i18n` y sus entradas en es/en/zh: ver `traducciones-ui`.
- Añadir bordes o sombras a botones, desplegables o buscadores nuevos: el protocolo es superficie sin borde y contraste por fondo (ver `references/CONTROLES.md` → «Protocolo de controles sin borde»).
- Usar un selector descendiente que alcance HTML generado: `.search-dropdown-content strong` ponía en `display:block` las negritas del Markdown del snippet (una palabra por línea). El título se selecciona con `> strong` para no afectar al contenido.
- Cambiar `touch-action:none` en un área de dibujo sin ofrecer otra forma de desplazarse.

## 5. Verificación final

- [ ] La crítica cita selectors y medidas reales (antes/después).
- [ ] El diff usa tokens `--ls-*` y no colores fijos nuevos.
- [ ] Comprobado en tema claro/oscuro y en móvil cuando aplica.
- [ ] `npx tsc --noEmit`, `npm test`, `git diff --check` en verde.
- [ ] El presupuesto de `!important` de `src/css-budget.test.ts` no sube (bájalo al consolidar).

**Capas de `style.css`**: base → capa de tema (`:root:is([data-theme], :not([data-theme])) …`) → PNB al final. Un mismo selector repetido entre capas es intencional (cada capa aporta un modo); solo se consolidan bloques **de la misma capa** que se pisan entre sí. `node scripts/frontend-size-report.mjs` lista los duplicados y `src/css-budget.test.ts` impide que suba el número de `!important`.

## Referencias

- Tokens y componentes: `src/style.css` (`:root`, sidebar, diálogos de Desktop), `src/mobile/mobile.css` (Mobile, con el puente de tokens), `src/pdf.css`, `src/bibliography.css`.
- Índice técnico y mapa de vistas: skill `estructure`.
- Navegador y capturas: skill `browser` y `calidad-pruebas` → `references/VERIFICACION-MANUAL.md`.
- Controles específicos: `references/CONTROLES.md`; textos: skill `traducciones-ui`.

## Callouts nativos (2026-12-18)

`src/views/callouts.ts` define los tipos integrados, el registro de iconos vectoriales 24×24 y la persistencia de los personalizados (`sinnotas-callouts-v1`); `src/views/callout-picker.ts` es el selector: lista en 2 columnas `fit-content` y creador compacto con nombre, icono y color. El bloque guarda `callout::`, `callout-title::`, `callout-icon::` y `callout-color::` en su propio Markdown, así que la definición viaja con la nota. Estilo: caja tintada **sin borde lateral** con `--callout-tint` / `--callout-body` / `--callout-ink` en `style.css` y `mobile.css`; el encabezado mezcla el color del callout con el texto del tema para superar AA. Pruebas: `src/views/callouts.test.ts`.

## Transición de tema y acento

`src/theme-transition.ts` → `applyThemeChange` apaga las transiciones globales mientras se aplican `data-theme`/`data-accent` y usa View Transitions (crossfade de 180 ms) cuando el WebView las soporta; sin soporte o con movimiento reducido, el cambio es directo. Evita que miles de elementos animen a la vez (parecía un freeze). Lo usan `settings/appearance-panel.ts` y `mobile/appearance.ts`; el arranque aplica sin animación. Pruebas: `src/theme-transition.test.ts`.
