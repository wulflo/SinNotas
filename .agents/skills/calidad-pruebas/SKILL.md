---
name: calidad-pruebas
description: Escribir y revisar pruebas Vitest y Rust de SinNotas, investigar bugs con hipótesis verificables y simplificar/refactorizar con diffs pequeños sin cambiar comportamiento; verificar en el navegador integrado los cambios visibles en modo web y preparar la matriz manual de escritorio Tauri (menú contextual, portapapeles, mando, arrastre); usar al añadir tests, depurar, limpiar código o cerrar fases con pruebas pendientes de comprobación en la app.
---

# Calidad, pruebas y depuración — SinNotas

Propósito: que cada cambio tenga una prueba que guarde una invariante real y que la depuración termine en una causa, no en un parche. **Revisa y reporta**; no cambies código salvo petición explícita.

**Origen:** adaptado y fusionado de las skills descargadas `vitest`, `rust-write-tests`, `tdd`, `debug`, `code-simplifier`, `refactor`, `rust-refactor` y `typescript` (paquete `dot-skills/.curated`). Se conservan las reglas aplicables a este repo; se descartan las de stacks que no usa (React, Next, Tailwind, Rails…).

## 1. Línea base (no dar por buena una verify antigua)

```bash
npx tsc --noEmit
npm test                 # 1843 pruebas / 253 archivos (verificación 2026-12-23)
npm run build
cargo test --manifest-path src-tauri/Cargo.toml --lib --locked   # 172 pasadas + 1 ignorada; 2 smoke de perf condicionados a SINNOTAS_PERF_VAULT
cargo fmt --all -- --check                                        # limpio; `cargo fmt --all` para reordenar
git diff --check
```

Los recuentos cambian con cada fase: **`npm test` es la fuente autorizada**, no un número copiado en una skill. Si difiere, ejecútalo y actualiza la cifra aquí y en la checklist de la fase. Nota: `ci.yml` fija `dtolnay/rust-toolchain` a la revisión que instala Rust 1.100.0; reproduce el clippy del CI con `cargo clippy --locked -- -D warnings`.

Sincronía de release: `src/version-sync.test.ts` falla si `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `snapcraft.yaml` o el metainfo de Flatpak no coinciden entre sí; `npm run release:bump -- X.Y.Z` las actualiza todas de una vez (ver `docs/RELEASE.md`).

## 2. Vitest en este repo

- Los tests puros van junto al módulo: `src/editor/*.test.ts`, `src/views/*.test.ts`, `src/store/*.test.ts`, `src/shortcuts.test.ts`, `src/i18n.test.ts`.
- `desktop.ts` no tiene tests: antes de testear DOM, extraer la lógica a un helper puro (`tree-engine.ts`, `flashcard-markers.ts`, `shortcuts.ts` son el patrón).
- Los tests que usan DOM llevan `// @vitest-environment happy-dom` (configuración en `vite.config.ts`, dependencia en `package.json`).
- **Aislamiento:** limpiar `localStorage` en `beforeEach`; restaurar preferencias (idioma, pestaña de ajustes) en `afterEach`; `vi.restoreAllMocks()` después de cada test con spies. Nada de estado mutable compartido entre tests.
- Nombre descriptivo y patrón Arrange–Act–Assert; una aserción lógica por test; factories para datos complejos (`block()`, `page()`…).
- Cubrir el caso normal **y** el límite: vacío, duplicado, nota con `::` sin espacios, selección con padre e hijo, orden de ramas disjuntas, error de guardado con rollback.
- Invariantes de arranque: si el estado persistido puede estar vacío, probar el constructor con `localStorage.setItem(..., "[]")` además del dato corrupto (caso real: `VaultStore` + `currentPage.title` en `desktop.ts`). El test debe fallar antes del arreglo y verificar la invariante, no solo que no lance.
- La misma invariante aplica **después** de cargar: `replaceVault([])` seguido de `ensureNonEmpty()` debe dejar una nota, y una bóveda no vacía no debe provocar escrituras. Probar ambos lados.
- Si el cambio es en i18n, comprobar las tres claves (es/en/zh) con `translate()` tras `setLanguagePreference()` (`src/i18n-coverage.test.ts` vigila la cobertura).
- **Tarjetas y modos:** todo cambio en flashcards, imágenes en bullets, tablas o CSS de repaso se prueba con la matriz `src/views/flashcard-test-matrix.ts` desde `src/views/flashcard-image-layout.test.ts`: 3 tipos (`basic #card`, `cloze ==…==`, `oclusión`) y 2 superficies (**Desktop** = `src/desktop.ts` + `src/style.css`, **Mobile** = `src/mobile/review-app.ts` + `src/mobile/mobile.css`). Añadir la nueva aserción a esa matriz, no un test suelto de un solo caso. El formato inline `Pregunta :: Respuesta` ya no genera tarjeta.
- Los cambios de comportamiento visual sin motor de layout se cubren comprobando la regla CSS con regex sobre el archivo, como hacen `src/settings-layout.test.ts`, `src/headbar-layout.test.ts`, `src/kanban-layout.test.ts`, `src/dialog-layout.test.ts`, `src/journals-layout.test.ts`, `src/find-bar-layout.test.ts` y `src/views/all-pages-table-typography.test.ts` (no `security-innerhtml.test.ts`, que revisa asignaciones `innerHTML`).
- **No inducir el bug con el propio test:** para medir scroll/foco usar `focus({preventScroll:true})`; un `focus()` normal mueve el scroll y hace creer que hay una regresión.

## 3. Rust (`src-tauri`)

Antes de escribir un test, responder «¿qué puede romperse?»:

1. ¿Qué invariante mantiene este código? (ruta dentro del vault, límites de render, contención de PDFs…)
2. ¿Qué caso límite la violaría? (symlink, `..`, archivo vacío, cabecera falsa, longitud extrema)
3. ¿Qué diferencia de plataforma aparecería? (separadores de ruta, sensibilidad a mayúsculas, symlinks en Windows)
4. ¿Qué podría romper un refactor futuro? (campo nuevo no serializado, cambio de orden de vencimientos)

- Comparar el objeto completo, no solo `is_ok()`; comprobar también el mensaje de error y que no se escribió fuera del vault.
- Tests de symlink bajo `#[cfg(unix)]`; en Windows se omiten si no hay privilegios.
- `cargo test --manifest-path src-tauri/Cargo.toml --lib` y `rustfmt --check`. Los dos tests de `perf_e2e_tests.rs` necesitan `SINNOTAS_PERF_VAULT`.
- En Windows el harness de test usa 2 MB de stack y los tests de anidamiento profundo lo desbordan (`STATUS_STACK_OVERFLOW`): ejecutar con `RUST_MIN_STACK=16777216`.

## 4. Depuración dirigida por hipótesis

1. Reproducir antes de investigar: buscar por símbolo/selector, no por número de línea.
2. Separar síntoma de causa; escribir esperado vs real; revisar cambios recientes (`git log`, `git blame`).
3. Una hipótesis a la vez; localizar el **dónde** antes del **por qué**; descartar lo obvio primero.
4. Búsqueda binaria sobre el código (comentar/aislar bloques) y logging estratégico de entradas/salidas.
5. Confirmar la causa con un test que falle; arreglar; volver a ejecutar la suite completa.
6. No dejar `console.log` de depuración ni rutas absolutas de esta máquina en el código.
7. **No dar por válida una prueba UI hecha justo después de editar código**: Vite recarga la pestaña (HMR) y un render fresco oculta los estados pegados del WebView. Termina todos los cambios, espera a que el servidor sirva el código nuevo y ejecuta la secuencia completa en una sola sesión, sin editar nada en medio.
8. **No fuerces el blur con clics en otro editor para simular al usuario**: eso dispara `renderBlocksTree()` y enmascara fallos de foco. Prueba también clics en zonas no enfocables (título, fondo) y comprueba `document.activeElement` antes de dar por bueno el desenlace.
9. Si el síntoma aparece solo en Tauri, recuerda que el WebView no repinta ni blurea igual que Chromium: verifica el valor guardado en disco/IndexedDB y el `hidden` del DOM, no solo la captura. `closeActiveImageEditor()` existe para ese caso.

## 4.5 Verificación manual en el navegador integrado

El procedimiento y la matriz están en
[`references/VERIFICACION-MANUAL.md`](references/VERIFICACION-MANUAL.md) (fusión de
la antigua skill `verificacion-manual`). Lo esencial:

- Usar las herramientas `browser.*`: `snapshot` da refs que **caducan** tras cada snapshot/navegación; `wait` devuelve `met:false` sin lanzar (comprobarlo); `console`/`network.*` para errores y peticiones; `screenshot` como evidencia.
- No sobrescribir la bóveda del navegador para probar sin permiso explícito.
- Cada cambio de código recarga la pestaña por HMR: agrupa los cambios y ejecuta la secuencia completa al final.
- No se puede automatizar: menú contextual nativo del WebView, portapapeles del sistema, mando y APK. Eso va a la matriz manual de Tauri/Android.

## 5. Simplificar y refactorizar sin romper

- Conservar salidas, mensajes de error, firmas públicas y efectos secundarios (guardados, eventos, foco).
- Diff pequeño y revisable: tocar solo el código relacionado con el cambio, no «limpiar» archivos vecinos.
- Las convenciones del repo ganan sobre las mejores prácticas genéricas: estilo de `src/desktop.ts`, tokens `--ls-*`, patrón de `tree-engine.ts`.
- Rust: decidir modo **defensivo** (añadir tipo/abstracción por seguridad) frente a **ofensivo** (borrar indirección que solo reenvía). No quitar capas de seguridad; no añadir abstracciones donde no aportan.
- TS: exports con tipo explícito, evitar `await` dentro de bucles, `Promise.all` solo para operaciones independientes **y acotado** (ver skill `vault-performance-guard`).
- Frontera Tauri: construir los argumentos de `invoke` en `src/tauri/commands.ts` con tipos compartidos; un test por wrapper comprueba la forma exacta. Los `await` que mutan estado usan `isStaleMutation()` para descartar resultados obsoletos.
- Antes de terminar: `npx tsc --noEmit`, `npm test`, `git diff --check`. Si el refactor tocó Rust, también `cargo check`.

## Checklist antes de responder

- [ ] ¿La prueba verifica una invariante o solo repite el happy path?
- [ ] ¿Hay limpieza de estado y mocks entre tests?
- [ ] ¿Se reproduce el bug y se confirmó la causa con un test que fallaba?
- [ ] ¿El diff conserva errores, firmas y efectos secundarios?
- [ ] ¿Suite completa y `git diff --check` en verde?

## Referencias

| Tema | Dónde |
| :--- | :--- |
| Índice técnico | skill `estructure` → `references/Estructure.md` §15; desvío docs/código: `node scripts/check-doc-drift.mjs` |
| Matriz de tarjetas | `src/views/flashcard-test-matrix.ts`, `flashcard-image-layout.test.ts` |
| CSS por regex | `src/settings-layout.test.ts`, `src/headbar-layout.test.ts`, `src/kanban-layout.test.ts`, `src/dialog-layout.test.ts`, `src/journals-layout.test.ts`, `src/find-bar-layout.test.ts`, `src/views/all-pages-table-typography.test.ts` |
| Verificación manual y matriz Tauri | `references/VERIFICACION-MANUAL.md` |
| Fases y decisiones | `docs/SinNotas.md` |


Para la verificación funcional exhaustiva usa la skill `protocolo-e2e`.

## Lección CI (v0.8.0)

El job «Run Rust tests» falló en `serialize_blocks_respects_max_depth_limit`: el test construía un árbol de 10.000 niveles y su **Drop recursivo** desbordaba la pila (STATUS_STACK_OVERFLOW) sin `RUST_MIN_STACK`. Se desmonta iterativamente al final del test y la suite pasa con la pila por defecto. No ocultar esto con `RUST_MIN_STACK` en CI: si un test necesita más pila, primero reducir la recursión o desmontar de forma iterativa.
