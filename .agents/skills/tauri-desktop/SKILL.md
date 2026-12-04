---
name: tauri-desktop
description: Revisar cambios Tauri v2 de SinNotas (config y CSP, capabilities/ACL, IPC, portapapeles, sistema de archivos, diálogos, opener, HTTP, updater, Android y build) usando las rutas y decisiones reales del repo; usar al tocar src-tauri, tauri.conf.json, capabilities o comandos invoke.
---

# Tauri de escritorio y móvil — SinNotas

Propósito: que un cambio en la capa Tauri respete el modelo de permisos, el vault y el empaquetado de esta app. **Revisa y reporta**; no cambies código salvo petición explícita.

**Origen:** adaptado y fusionado de las skills descargadas `tauri-config`, `tauri-ipc`, `tauri-security`, `tauri-framework-security`, `tauri-app-plugin-permissions`, `tauri-app-clipboard`, `tauri-app-file-system`, `tauri-app-dialog`, `tauri-app-opener`, `tauri-app-http-client`, `tauri-app-updater`, `tauri-mobile`, `tauri-build`, `tauri-app-develop`, `tauri-window` y `tauri-app-splashscreen`. La licencia de esas skills descargadas no está versionada; las dependencias reales del proyecto se listan en `THIRD_PARTY_LICENSES.md`, y el propio repo usa `LICENSE` (no `LICENSE.txt`).

## 1. Configuración y CSP

- `src-tauri/tauri.conf.json` es la fuente de verdad; los perfiles por plataforma van en sus secciones. No relajar la CSP para permitir portadas remotas: la decisión del repo es validar hosts en código y dejar que Tauri bloquee las remotas (§A1 de la decisión registrada en `docs/SinNotas.md`). Única excepción documentada: `img-src https://covers.openlibrary.org` (validada en `bibliography_lookup.rs`), sin abrir `connect-src`.
- `vite.config.ts` decide `desktop` vs `flashcards` con `VITE_APP_MODE` / `TAURI_ENV_PLATFORM`. Un cambio aquí afecta al APK de repaso.
- Verificar siempre con `npm run build` y `cargo check --manifest-path src-tauri/Cargo.toml --lib`.

## 2. Capabilities y ACL (mínimo privilegio)

- `src-tauri/capabilities/default.json` declara los permisos; `desktop.json` y `android.json` son específicos. `src-tauri/gen/schemas/` es generado: no editar a mano.
- Plugins activos reales: `clipboard-manager`, `fs`, `dialog`, `os`, `opener`, `process`, `updater`, `http`, `android-fs`. Añadir solo el permiso que la función necesita. **Sobre `fs` y scope del vault:** hoy el único permiso `fs` en ACL es `fs:allow-write-file` con scope `$APPCACHE/SinNotas-update.apk` (para el actualizador Android); la contención del vault **no** se acota por ACL sino en Rust (`resolve_vault_path`, `resolve_note_path`, `write_file_atomically` con `write_new_file`/`create_new`, `validate_image_file`, `resolve_image_path` con `read_image_data`, `fetch_remote_image` con IP fijada).
- Antes de proponer un permiso nuevo, comprobar si ya existe (`allow-read-image`, `allow-read-text`, etc.). Un aviso de permiso del WebView **no** se arregla añadiendo capabilities de Tauri.

## 3. IPC (frontend ↔ Rust)

- Comandos `#[tauri::command]` en `src-tauri/src/lib.rs`, registrados en `invoke_handler`; tipos compartidos en `src/types.ts`; llamadas desde `src/desktop.ts` y vistas.
- Si se añade/quita un comando, revisar los tres sitios (definición, registro, llamada). Los tipos del payload deben coincidir con la interfaz TS.
- Los comandos que transportan datos de dominio se llaman desde `src/tauri/commands.ts`: ahí se construyen los argumentos (`assertRequired` solo en dev) y se normalizan las formas del payload. Caso real: Rust serializa `Backlink` como `source_page`/`source_path`/`line_number`, pero `vault.ts` leía `sourcePage` y reventaba al renombrar; `findBacklinksCmd()` acepta ambas formas y devuelve la canónica. Al añadir un wrapper, añadir un test en `src/tauri/commands.test.ts` con la forma exacta de los argumentos y del payload. Los `await` que mutan estado capturan un epoch y usan `isStaleMutation()` antes de aplicar el resultado.
- **La validación de contención vive en Rust**: `resolve_note_path`, `resolve_vault_path`, `write_file_atomically` (con `write_new_file`/`create_new`), `validate_image_file`. Una validación solo en frontend no cierra un hallazgo de seguridad. Las lecturas IPC están acotadas (`read_image_bytes_bounded`, `read_text_bounded`, `check_byte_limit`).

## 4. Portapapeles (caso real del repo)

- `readImage`/`readText` del plugin no piden permiso al WebView; `navigator.clipboard.read()` sí lo pide en Windows/WebView2.
- Toda lectura debe estar ligada a una acción del usuario. El menú contextual de Pegar debe usar el mismo camino que Ctrl+V (`pasteNativeClipboardImage`), no una API distinta.
- Para **escribir** texto, usar `writeClipboardText()` de `desktop.ts` (también lo usa la vista PDF vía `PdfReaderHost.copyText()`): en Tauri llama a `writeText` del plugin (declarado en `capabilities/default.json` como `clipboard-manager:allow-write-text`), luego Clipboard API y por último textarea + `execCommand`. No llamar a `navigator.clipboard.writeText` directamente en handlers: en WebView puede rechazarse sin promesa manejada y el botón parece no hacer nada (caso real del menú «Copiar enlace [[...]»).

## 5. Sistema de archivos

- Toda ruta del vault pasa por `resolve_vault_path`; rechazar symlinks que salgan del vault y componentes `..`. Escritura atómica y `create_new` para no seguir symlinks de archivo.
- La decisión D4 de «no exponer rutas absolutas» aplica a **PDFs**: el front recibe `relativePath` o `link:<id>`. Las imágenes sí usan rutas canónicas absolutas por IPC (`resolve_image_path`), siempre validadas después por `resolve_vault_path`/`resolve_note_path` en Rust.
- Bóvedas de prueba solo en `/tmp/opencode`; no tocar una bóveda real para pruebas destructivas.

## 6. Diálogos, opener y HTTP

- Confirmaciones y selectores de archivo pasan por el plugin `dialog`; en modo web hay alternativas. Comprobar cancelación y mensajes de error.
- Enlaces externos: allowlist de protocolos y hosts, sin `javascript:`/`file:` arbitrarios. El actualizador Android depende de `plugins.http.scopeRedirects: true` y de `maxRedirections` acotado en `androidFetchInit()`: sin eso, un redirect podía eludir la capability.
- Búsqueda de metadatos (`src-tauri/src/bibliography_lookup.rs`): hosts constantes, HTTPS, sin redirecciones, `rustls`, timeouts, límite de respuesta, rate limit y caché. El frontend nunca construye la URL.

## 7. Updater, build y release

- La clave privada de firma vive en GitHub Secrets; en el repo solo la pública de `tauri.conf.json`. Ver `docs/KEYSTORES.md` y `docs/RELEASE.md`.
- No tocar `dist/`, `src-tauri/target/`, `node_modules/` ni APKs firmadas. Los binarios de PDFium se descargan en el release, no se versionan.

## 8. Android / modo repaso

- La APK usa `VITE_APP_MODE=flashcards` (o `TAURI_ENV_PLATFORM=android`). El safe-area se parchea con `scripts/patch-android-safe-area.mjs` y la dependencia `androidx.documentfile:documentfile` que necesita `tauri-plugin-android-fs` para SAF con `scripts/patch-android-documentfile.mjs`; ambos corren con `npm run android:patch` tras `tauri android init`.
- Cambios en el editor de escritorio no deberían alterar la vista de repaso; verificar ambos modos.
- Permisos de Android se declaran aparte: revisar `capabilities/android.json` y el manifiesto generado.

## 9. Ventana y splash

- Barra de título personalizada en `index.html`; `src/splash.ts` controla el splash. La biblioteca de diálogos propios usa `hasMountedModal` para evitar abrir unos sobre otros.
- Los atajos globales de la app se registran en `src/desktop.ts`; no duplicarlos con `global-shortcut` del plugin salvo decisión explícita.

## 10. Hallazgos de la auditoría 2026-11-28 (cerrados en fase 10)

La evidencia original (`09-seguridad.md` / `10-seguridad-cerrada.md`) fue externa y ya no está en el árbol ni en `~/Descargas`. No reintroducir estas regresiones:

1. **W1 — redirects del updater Android.** `tauri.conf.json` activa `plugins.http.scopeRedirects`, `capabilities/android.json` incluye los hosts de assets de GitHub y `src/services/updater.ts` → `androidFetchInit()` fija `maxRedirections` (`ANDROID_MAX_REDIRECTS = 5`). Sin `scopeRedirects`, un 3xx podía salir del allowlist.
2. **W2 — `write_file_atomically`.** Usa `write_new_file()` (`OpenOptions::create_new(true)` + `write_all`) para el temporal; conserva `remove_file` y `rename`. Test con symlink existente.
3. **W3 — lecturas IPC sin cota.** `read_image_bytes_bounded()` (metadata + `take`) y `check_byte_limit()` acotan imágenes a `MAX_IMAGE_FILE_BYTES` y notas a `NOTE_MAX_BYTES`, también en SAF. Tests de límite exacto y sobredimensión. `read_image_data` rechaza SVG activo (`svg_has_active_content`).
4. **W4 — portapapeles en la vista PDF.** `PdfReaderHost.copyText()` delega en `desktop.ts writeClipboardText()`; `pdf-view.test.ts` verifica que no se usa `navigator.clipboard.writeText` directamente.

Notas de riesgo aceptado (sin cambios): CSP con la única excepción de `covers.openlibrary.org`; D4 restringe rutas absolutas a PDFs; `gen/schemas/` es generado y CI valida el manifiesto Android.

La auditoría de cierre de la fase de UI de Flashcards no añadió comandos, capabilities ni cambios de CSP: las únicas rutas nuevas que manejan contenido no confiable son `describeParentBlock()` → `renderMarkdownToHtml()` y su posterior `sanitizeHtml()` antes de `innerHTML` en `desktop.ts syncCardParentContext()` y `mobile/review-app.ts`. PoC con `onerror`/`<script>`/`javascript:` dio 0 atributos, 0 scripts y 0 enlaces ejecutables. `npm audit` y `npm audit --omit=dev`: 0 vulnerabilidades. `cargo audit` **ya está en CI** (`.github/workflows/ci.yml`, job `lint-and-test`): no añadir un segundo paso. El hook anti-CSS tiene tests unitarios en `markdown.test.ts` (`sanitizeStyleAttributeValue` rechaza `url()`, `position:fixed`, `z-index`). Un test estático (`src/security-innerhtml.test.ts`) exige que todo `innerHTML` dinámico use un saneador; no se añadió test de integración con DOMPurify porque happy-dom no reproduce el saneado de WebKit.

## Imágenes en bullets (hallazgo 2026-11-29)

- El WebView no siempre blurea un `contenteditable` al clicar en un elemento no enfocable: `desktop.ts closeActiveImageEditor()` fuerza el `blur()` desde el `pointerdown` global. Sin él, el editor de imagen se queda abierto hasta cambiar de nota.
- `leaveEditorSourceView()` excluye `.block-image-editor`: pasar su Markdown por `renderMarkdownText()` convierte los `_` del nombre de archivo en `<em>` y guarda una ruta inexistente (`img2026…` en vez de `img_2026…`). Si una imagen falla, comparar la ruta del `.md` con el nombre real en `assets/` antes de culpar a `convertFileSrc`.
- `sanitize_cached_note()` (`metadata_cache.rs`) descarta entradas de caché que referencian imágenes inexistentes para que el diario de deltas no reviva rutas corruptas tras reiniciar.
- La caché de WebKit (`~/.local/share/com.sinnotas.desktop/WebKitCache/`) puede conservar una respuesta fallida de `asset://localhost/...`; si el `.md`, el caché y el archivo están correctos pero sigue fallando, limpiar esa carpeta con la app cerrada.

## Checklist antes de responder

- [ ] ¿El cambio toca `tauri.conf.json` o capabilities? → verificar CSP y permiso mínimo.
- [ ] ¿Añade/quita un `#[tauri::command]`? → definición + `invoke_handler` + tipos TS + llamada.
- [ ] ¿Lee/escribe archivos? → pasa por `resolve_vault_path`, sin rutas absolutas al frontend.
- [ ] ¿Toca portapapeles? → mismo camino que Ctrl+V, sin `navigator.clipboard.read()` en Tauri.
- [ ] ¿Hace red? → allowlist, HTTPS, timeouts y sin datos sensibles en logs.
- [ ] ¿Afecta al build o al APK? → `npm run build`, `cargo check`, modo flashcards.

## Referencias

`src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/`, `src/desktop.ts`, `src/types.ts`, `docs/SinNotas.md`, `docs/RELEASE.md`, `docs/KEYSTORES.md`.
