# Benchmark en vivo: apertura de flashcards con 10.000 tarjetas

Medición: 2026-11-29. Actualizado: 2026-12-14 (flujo de tarjetas y estado del
índice; las cifras no se repitieron). Entorno: Chromium del navegador integrado,
`npm run dev` en `http://localhost:1420/`, **modo web** (sin Tauri/IPC). Bóveda
sintética inyectada en `localStorage["sinnotas-vault-v4"]`, sin tocar una bóveda
real; la bóveda original del navegador se restauró al terminar.

## Escenario

- 5.000 notas Markdown, 2 tarjetas por nota = **10.000 flashcards**.
- Por nota: una tarjeta básica (`Pregunta N :: Respuesta N #card`) y una de cloze
  (`{{c1::Cloze}} de ejemplo N #card`). 1.580.001 caracteres de JSON. Ambas
  sintaxis son las de la medición; hoy `::` ya no genera tarjeta y el cloze se
  escribe con `==resaltado==` (ver «Flujo actual»).
- Sin propiedades FSRS: todas las tarjetas son "nuevas". No se midió el filtro de
  vencidas con 10.000 `due-date`.
- Medición: `click(#nav-flashcards)` → sondeo hasta que `#card-progress-label`
  muestra `1 de 10000` y `#card-question` ya no dice "Cargando/Preparando".
  3 repeticiones frías (recarga entre ellas) + reentrada con caché.

## Resultados (2026-11-29, históricos)

| Métrica | Valor |
|---|---|
| Arranque recarga → navegación lista | 136 / 144 / 145 ms |
| Primera tarjeta, **arranque frío** | **4.370 / 4.200 / 4.465 ms** (mediana 4.370 ms) |
| Reentrada a la vista con caché fresca | **22,5 ms** |
| 200 tarjetas (100 notas) | 516 ms |
| 2.000 tarjetas (1.000 notas) | 1.616 ms |
| 10.000 tarjetas (5.000 notas) | ~4.200–4.465 ms |
| Heap JS al terminar | 57–77 MB |
| Tareas largas (trace de 4 s) | 4 tareas, 359 ms de bloqueo, tarea máx. 333 ms |

Nota: la primera ejecución del día dio 25,4 s por compilación/HMR del servidor
Vite; se descartó como artefacto de entorno. Las cifras de arriba son ya con el
bundle caliente.

### Perfil CPU (4,2 s de escaneo)

| Función | Self time |
|---|---|
| `(program)` / `(idle)` | 999 ms / 530 ms |
| `DOMPurify.parseFromString` | **372 ms** |
| `clone` (DOMPurify) | **240 ms** |
| GC | 118 ms |
| `DOMPurify.sanitize` | 59 ms |
| `readProperty` / `renderInline` / `createHTML` | 46 / 46 / 41 ms |
| `_parseConfig2`, `_resolveSetOption2` | 61 / 33 ms |

## Análisis de la medición histórica

1. **El coste está en renderizar + sanear cada tarjeta al escanear**, no en FSRS.
   `FlashcardsManager.scanPages()` llama a `renderMarkdownToHtml()` (que internamente
   pasa por DOMPurify) una o dos veces por tarjeta —más el render del bloque padre y,
   en cloze, las variantes *gap* y *reveal*. Con 10.000 tarjetas eso son decenas de
   miles de `DOMPurify.sanitize`, cada uno con `parseFromString` + `clone` de un
   fragmento DOM. Coincide con el perfilado.
2. **FSRS no se recalcula al abrir.** Solo `parseBlockFSRS()` lee propiedades por
   tarjeta; `previewRatings()` se ejecuta únicamente para la tarjeta visible.
   `rescheduleFSRS`/`migrateLegacyFSRS` pertenecen a mantenimiento explícito.
3. **El loader por lotes cumple su función**: el progreso avanza ~300 notas por
   cada 200 ms y `chunkSize` se adapta (16→64). Solo 4 tareas superaron 50 ms;
   el bloqueo total fue 359 ms en 4 s. La mayor tarea (333 ms) parece concentrarse
   al finalizar (`setDetectedCards` → `applyPageFilter` → ordenación y pintado).
4. **La caché funciona**: entrar por segunda vez cuesta 22,5 ms. El escaneo se
   reutiliza y solo se repite filtro/orden sobre las 10.000 tarjetas.
5. **Escalabilidad**: 200 → 2.000 → 10.000 tarjetas da 516 ms → 1.616 ms →
   ~4.370 ms. El crecimiento es casi lineal; no hay una meseta ni un `Promise.all`
   desbocado en esta ruta.
6. El dato histórico de `docs/BENCHMARK.md` (1.415,70 ms para 10.000
   tarjetas potenciales) medía `scanPages` en un arnés de módulos; aquí se mide la
   app completa en Chromium real, con el DOM y el pintado incluidos, por lo que no
   son cifras contradictorias.

## Recomendaciones — aplicadas en Fase 7

1. ✅ **Render diferido de Markdown**: `scanPages()` guarda Markdown en
   `Flashcard.renderSource` y `question`/`answer` son getters diferidos;
   `materializeCard()` se llama solo al mostrar la tarjeta y en la ventana del
   explorador.
2. ✅ **Cloze sin doble render**: la variante *reveal* se calcula al mostrar la
   respuesta; la *gap* al materializar la pregunta.
3. ✅ **Fechas numéricas**: `dueMs`/`lastReviewedMs` se sincronizan en el scan,
   `rate()` y `updateCardInSession()`. Además `parseIsoMs()` sustituye a
   `Date.parse` en todo el manager; test con 10.000 tarjetas y spy: **0 llamadas**.
4. ✅ **Explorador virtualizado**: ya paginaba por filas
   (`FLASHCARD_EXPLORER_PAGE_SIZE`); el orden usa las fechas numéricas.
5. ✅ **Índice derivado**: Markdown sigue siendo la fuente de verdad. El índice
   es hoy compacto v3 (`CardIndexFile` con páginas internadas y
   `StoredCardEntry` de tamaño fijo) y vive en el directorio de datos de la app,
   **fuera de la bóveda** (en web/Mobile, el espejo equivalente en
   `localStorage`). Consulta paginada `query_repetition_cards` → solo IDs +
   total.

### Medición Fase 7 (Tauri release, bóveda real de 3 tarjetas)

```sh
SINNOTAS_PERF_VAULT=/home/alonso/Descargas/apuntess \
  cargo test --release perf_e2e_fase7_index_query -- --nocapture
```

- Carga del índice: 0,340 ms la primera, ~0,011 ms las siguientes.
- Consulta paginada: 0,018 ms la primera, <0,001 ms las siguientes.
- Payload de la ventana de 3 IDs: 120 B. Binario del índice: 463 B.
- Prueba sintética con 100.000 entradas: ~7–9 ms en release, payload <100 KB.
- La escritura del índice se omite si no cambiaron las entradas ni la huella
  (hash de contenido, no mtimes).

Estas cifras son una cota inferior: no incluyen la serialización IPC al front.

## Flujo actual de tarjetas (2026-12-13)

Las cifras de arriba son históricas: desde entonces cambió la sintaxis y la
ruta de repaso. Estado actual:

- **Tipos**: básica (`#card` con el reverso en los bullets hijos), cloze
  (`==hueco==` dentro del bullet) y oclusión de imagen. `Pregunta :: Respuesta`
  ya no genera tarjeta.
- **Programación**: `scheduler.ts` es el intermediario entre el estado y el
  motor FSRS-7 (34 pesos; decisión y previews por la misma ruta). Un paso que
  cruza la medianoche pasa a interday y cuenta contra el límite diario.
- **Cola**: entierro de hermanas tras calificar, suspensión de sanguijuelas,
  límites diarios por mazo y filtro global de notas (lista blanca/negra).
- **Índice**: compacto v3, fuera de la bóveda, con `card_count` por grupos de
  oclusión y flags de sanguijuela/suspendida/enterrada. En Tauri la ventana la
  sirve `query_repetition_cards`; en web/Mobile se reconstruye desde Markdown.
- **Simulador de carga**: `load-simulator.ts` estima repasos, pico de
  pendientes y días por encima del límite con la curva FSRS.
- **Pruebas**: `flashcard-test-matrix.ts` cubre los 3 tipos × Desktop/Mobile en
  `flashcard-image-layout.test.ts`.

### Medición 2026-12-14 (flujo actual, web)

- Bóveda sintética: 5.000 notas × 2 tarjetas = **10.000 tarjetas** (1.635.013
  caracteres de JSON en `localStorage`), con la sintaxis actual (básica con
  reverso hijo y cloze por `==resaltado==`).
- Entorno: Chromium del navegador integrado, `npm run dev`, modo web; la bóveda
  ya está parseada en el arranque (no incluye el tiempo de arranque de la app).
- Método: clic en Flashcards → sondeo cada 50 ms hasta que la pregunta de la
  tarjeta visible aparece y el contador está poblado.

| Medición | Valor |
|---|---|
| Primera tarjeta tras el clic | **56 ms** (resolución del sondeo: 50 ms) |
| Reentrada a la vista | **56 ms** |
| Heap JS | 45 MB tras la primera, 57 MB tras la reentrada |

La mediana histórica de 4.370 ms se tomó ANTES del render diferido de la Fase 7;
esta cifra mide el mismo arranque con esas optimizaciones aplicadas.

## Limitaciones

- Las cifras son del flujo del 2026-11-29 (sintaxis `::`/`{{c1::…}}`, índice v2):
  no incluyen los cambios de cola, programación ni el índice compacto actual.

- Modo web únicamente: no se mide `load_vault`, `read_pages_cached` ni el arranque
  metadata-only de Rust.
- Tarjetas todas nuevas: no se evalúa el coste real de 10.000 fechas FSRS vencidas.
- Un solo navegador y una sola máquina; los heap shots son observaciones puntuales,
  no prueba de fuga de memoria.
- No se modificó código de aplicación para instrumentar: todo se midió desde la
  consola del navegador con `performance.mark` y sondeo del DOM.
