# Benchmark en vivo: apertura de flashcards con 10.000 tarjetas

Fecha: 2026-11-29. Entorno: Chromium del navegador integrado, `npm run dev` en
`http://localhost:1420/`, **modo web** (sin Tauri/IPC). Bóveda sintética inyectada
en `localStorage["sinnotas-vault-v4"]`, sin tocar una bóveda real; la bóveda
original del navegador se restauró al terminar.

## Escenario

- 5.000 notas Markdown, 2 tarjetas por nota = **10.000 flashcards**.
- Por nota: una tarjeta básica (`Pregunta N :: Respuesta N #card`) y una de cloze
  (`{{c1::Cloze}} de ejemplo N #card`). 1.580.001 caracteres de JSON.
- Sin propiedades FSRS: todas las tarjetas son "nuevas". No se midió el filtro de
  vencidas con 10.000 `due-date`.
- Medición: `click(#nav-flashcards)` → sondeo hasta que `#card-progress-label`
  muestra `1 de 10000` y `#card-question` ya no dice "Cargando/Preparando".
  3 repeticiones frías (recarga entre ellas) + reentrada con caché.

## Resultados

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

## Análisis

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
6. El dato histórico de `docs/BENCHMARK-2026-10-29.md` (1.415,70 ms para 10.000
   tarjetas potenciales) medía `scanPages` en un arnés de módulos; aquí se mide la
   app completa en Chromium real, con el DOM y el pintado incluidos, por lo que no
   son cifras contradictorias.

## Recomendaciones (no aplicadas; requieren decisión)

1. **Render diferido de Markdown**: que `scanPages()` guarde pregunta/respuesta como
   texto plano y llame a `renderMarkdownToHtml()`/`sanitizeHtml()` solo para la
   tarjeta visible (`updateFlashcardUI`) y para la ventana visible del explorador.
   Es el cambio con mayor impacto esperado sobre los ~4 s.
2. **Cloze sin doble render**: calcular la variante *reveal* solo cuando el usuario
   pulsa "Mostrar respuesta", en vez de renderizar *gap* y *reveal* en el escaneo.
3. **Fechas numéricas**: `isDue()` y `orderReviewCards()` hacen `Date.parse` por
   tarjeta (dos veces). Guardar `dueMs`/`lastReviewedMs` al parsear cada tarjeta
   evita ese trabajo en cada apertura y en cada reentrada.
4. **Explorador virtualizado**: el propio código comenta el coste de ~200.000
   `Date.parse` al renderizar el explorador; aplicar ventana y caché de fechas.
5. **Medir la ruta Tauri aparte**: este benchmark es web; no cruza IPC. Conviene
   repetir con `metadataOnly:on` (frío y caliente) midiendo el payload de
   `readPagesCachedCmd` y la hidratación de lotes de 16–64 notas.

## Limitaciones

- Modo web únicamente: no se mide `load_vault`, `read_pages_cached` ni el arranque
  metadata-only de Rust.
- Tarjetas todas nuevas: no se evalúa el coste real de 10.000 fechas FSRS vencidas.
- Un solo navegador y una sola máquina; los heap shots son observaciones puntuales,
  no prueba de fuga de memoria.
- No se modificó código de aplicación para instrumentar: todo se midió desde la
  consola del navegador con `performance.mark` y sondeo del DOM.
