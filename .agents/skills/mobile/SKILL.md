---
name: Mobile Android
description: Auditar y corregir la app Android de SinNotas (API 33+) cuando fallen el botón «Mostrar respuesta», los archivos de progreso .txt y el deshacer/rehacer, el borrado o renombrado de notas, o las ediciones que parecen revertirse. Usar al hablar de APK, móvil, bóveda SAF, `review-ring.txt`, `focus-stats.txt`, ediciones perdidas o compatibilidad con Android 13. No sustituye a `fsrs7-audit` (motor FSRS) ni a `tauri-desktop` (configuración/IPC general).
---

# Mobile Android — SinNotas

Propósito: revisar y reportar la superficie Mobile (`src/mobile/review-app.ts`) y su backend SAF/Tauri,
y arreglar fallos **solo cuando el usuario lo pida explícitamente**. Toda afirmación debe apoyarse
en código o en una captura `adb logcat` real.

## 1. Reglas críticas (leer primero)

1. **Un archivo de progreso `.txt` se escribe con MIME de texto.** En `SafStorage::write_progress_file`
   (`src-tauri/src/lib.rs`) el MIME pasado a `new_file_with_contents` debe corresponder a la extensión
   real. Pasar `Some("application/json")` hace que SAF añada `.json` al nombre del `.txt`; como el
   índice no encuentra el archivo `.txt`, cada escritura genera copias numeradas con sufijo `.json`.
   Nunca introducir formatos legacy (`.sinnotas/progress/reviews.json`, `SINNOTAS-REVIEW-LOG`) ni migrarlos.
   Ojo con la purga legacy: `LEGACY_REVIEWS_SHARD_DIR = ".sinnotas/progress/reviews"` es hoy el padre de
   los `.txt` nuevos; `FsStorage::delete_progress_path()` puede borrar el directorio entero y con él
   las stats mensuales vigentes. La purga debe tocar solo los archivos legacy declarados.
2. **En Android todas las operaciones de notas van por `active_storage()`.** `active_root()` devuelve un
   `PathBuf` vacío en SAF (`lib.rs`, `root: PathBuf::new()`); cualquier comando que use
   `active_root() + resolve_note_path()` falla con `El vault activo no está disponible.` al
   `canonicalize("")`. `delete_page` y `rename_page` todavía tienen ese patrón: deben delegar en
   `SafStorage::delete_note` / `rename_note`, como ya hacen `save_page` y `read_note`.
3. **El estado `busy` es de persistencia, no de interacción.** `rate()` pone `busy=true` y dibuja la
   tarjeta siguiente antes de terminar `savePage` + `reviewProgress.record()`; en Android esos `await`
   son IPC/SAF y pueden durar. El handler de clicks y `reveal()` descartan el tap sin feedback, mientras
   `setBusy()` no deshabilita el botón «Mostrar respuesta». No bloquear acciones puramente visuales
   (revelar, menú) con el flag de persistencia; si se bloquea, deshabilitar el control y avisar.
4. **Ninguna escritura puede parecer revertida.** Tras guardar, reverificar leyendo desde el storage
   activo; `write_file_truncating` debe truncar de verdad y actualizar el índice SAF. Vigilar
   `syncFromDiskIfIdle` (foco/visibilidad): si dispara una recarga durante una escritura en curso,
   puede repintar el contenido anterior. No hacer rollback en memoria sin reescribir el archivo.
5. **Compatibilidad mínima Android 13 (API 33).** `tauri.conf.json → bundle.android.minSdkVersion = 33`
   y `gen/android/app/build.gradle.kts → minSdk = 33` son la base; `compileSdk`/`targetSdk` pueden ser
   superiores, pero toda API posterior a 33 debe estar protegida. No subir `minSdk` ni activar
   `OnBackInvokedCallback` sin decidir antes qué pasa con el botón Atrás. Mantener el parche de safe
   area v2 (`npm run android:patch`) tras cada `tauri android init`.

## 2. Mapa

| Símbolo / ruta | Responsabilidad |
| --- | --- |
| `src/mobile/review-app.ts` — `bindEvents`, `reveal`, `rate`, `syncFromDiskIfIdle`, `setBusy`, `saveEditor`, `undo`/`redo` | Superficie Mobile: revealed, calificación, guardado y sincronización con disco |
| `src/views/flashcards-manager.ts` — `reveal`, `isRevealed`, `rate`, `applyPageFilter`, `resetReviewQueue` | Estado en memoria de la cola y de la respuesta |
| `src/store/vault.ts` — `savePage`, `deletePage`, `renamePage`, `enqueueFileOperation` | Cola de escrituras; quita la página del array **antes** del IPC |
| `src/store/review-progress.ts` + `src/editor/review-ring.ts`, `review-stats.ts` | Ring de 10 y estadísticas; `record()` hace varias escrituras |
| `src-tauri/src/lib.rs` — `VaultStorage`, `FsStorage`, `SafStorage`, `write_file_truncating`, `write_progress_file`, `active_root`, `active_storage`, `delete_page`, `rename_page` | Abstracción de almacenamiento; punto donde se originan los `.json` y el error de borrado |
| `src-tauri/src/trash.rs` | Papelera de notas en `app_data_dir()/trash/<huella>/` (filesystem real también con SAF, fuera de la bóveda), retención de 7 días. En Mobile corre la purga de arranque; restaurar/borrar se hace desde Ajustes en Desktop. |
| `src-tauri/src/{review_ring,review_stats,pomodoro_stats,pomodoro_state}.rs` | Constantes `RELATIVE_PATH` y contratos de los `.txt` de progreso; `review_ring` y `pomodoro_state` ya solo migran desde la bóveda a la caché local (sus rutas quedan para la limpieza de mantenimiento) |
| `scripts/patch-android-safe-area.mjs`, `scripts/patch-android-documentfile.mjs`, `src-tauri/gen/android/app/src/main/AndroidManifest.xml` | Puente de insets, dependencia SAF `androidx.documentfile` y configuración Android generada |
| `src-tauri/tauri.conf.json` | `minSdkVersion`, CSP, recursos y bundle Android |

## 3. Cómo diagnosticar con `adb`

```bash
export JAVA_HOME=/home/alonso/tools/jdk17
export ANDROID_HOME=/home/alonso/android-sdk
export NDK_HOME=$ANDROID_HOME/ndk/27.2.12479018
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
export VITE_APP_MODE=flashcards

npm run tauri android build -- --apk --debug --target aarch64
adb devices -l                      # debe decir "device", no "unauthorized"
adb shell pm list packages | grep -i sinnotas
adb logcat -c
adb shell monkey -p com.sinnotas.desktop -c android.intent.category.LAUNCHER 1
adb logcat -v threadtime | grep -iE ' [EWF] |Tauri/Console|sinnotas|FATAL|Exception'
```

Para inspeccionar la bóveda SAF (sustituir la ruta por la del usuario):

```bash
adb shell 'find "/sdcard/Documents/Archivos/Sin Notas/.sinnotas/progress" -type f | sort'
adb shell 'run-as com.sinnotas.desktop sh -c "find .sinnotas -type f | sort"'
```

Señales de alarma: nombres `*.txt.json` o `*.txt (N).json`, `review-ring.txt` que se sigue
escribiendo (el ring vive en app data desde 2026-12-13),
`E Tauri/Console: … El vault activo no está disponible.`, y `busy` que no libera tras calificar.

## 4. Hallazgos registrados (2026-12-04; C1 corregido, pendiente de verificar en móvil)

- **`.json` infinitos / sin undo-redo:** `SafStorage::write_progress_file` usaba
  `Some("application/json")`, ya corregido mediante `progress_file_mime_type()`
  (`.txt` → `text/plain`, `.json` → `application/json`). El proveedor SAF añade la extensión derivada del MIME, así que se crean
  versiones con sufijo `.json` de `review-ring.txt`, `reviews/YYYY/MM.txt`, `focus-stats.txt` y
  `pomodoro-state.txt` (+ duplicados numerados). En el dispositivo había 49 archivos con contenido válido
  (`SINNOTAS-REVIEW-RING:v1`, `SINNOTAS-REVIEW-STATS:v1`) pero extensión errónea; los más recientes se
  crearon durante la prueba. Las lecturas exigen la ruta exacta `.txt`, devuelven `None` y el ring queda
  vacío: `canUndo()/canRedo()` son `false` y `commitUndo()/commitRedo()` escriben en archivos invisibles.
- **Borrar nota:** `delete_page` → `active_root()` → `resolve_note_path()` → `canonicalize("")` →
  `El vault activo no está disponible.`. Corregido con `note_ops_delegate_to_storage()`:
  en SAF se delega a `SafStorage::delete_note` / `rename_note`; `vault.deletePage()` también restaura
  la nota en memoria si el IPC falla. Antes las tareas desaparecían de la UI aunque el `.md`
  permaneciera; ahora la nota se reinserta en su posición.
- **«Mostrar respuesta»:** `rate()` activa `busy` y renderiza la tarjeta siguiente antes de
  `savePage` + `record()`; el click y `reveal()` descartan el tap y el botón no se deshabilita. En web los
  `await` son inmediatos; en Android SAF no. Factores secundarios: `historyActionInFlight` y
  `syncFromDiskIfIdle` sobre eventos de foco/visibilidad.
- **Android 13+:** `minSdk` ya es 33 en configuración y Gradle; verificar en el dispositivo que el
  parche de safe area sigue aplicado (`SinNotasSafeArea v2` en `MainActivity.kt`) y que el permiso SAF
  persiste tras reiniciar.
- **Purga legacy (C6):** `legacy_purge_deletion_paths()` ya excluye
  `.sinnotas/progress/reviews`; antes incluía el directorio y `FsStorage::delete_progress_path()`
  hacía `remove_dir_all`, llevándose los `.txt` mensuales. Test
  `purge_deletion_list_preserves_current_monthly_review_stats` con `reviews/2026/12.txt`.
- **Borrado SAF en dispositivo (C3, hallazgo en logcat):** aunque `delete_page` ya delega en
  `SafStorage::delete_note`, `tauri-plugin-android-fs` 2.0.1 necesita
  `androidx.documentfile:documentfile` y no lo declara; sin él aparece
  `Failed resolution of: Landroidx/documentfile/provider/DocumentFile;`.
  `scripts/patch-android-documentfile.mjs` lo añade al Gradle generado vía `npm run android:patch`.
- **Auditoría `active_root()` (2026-12-05):** en SAF `ActiveVaultInner.root` es
  `PathBuf::new()`, así que `active_root()` devolvía `Ok("")` (no error) y solo
  fallaba al resolver la ruta; desde la corrección devuelve un error explícito
  en SAF. Revisados todos sus usos:
  - Con rama SAF: `delete_page`/`rename_page` (delegan en el storage),
    `read_image_data` (lee por document URI).
  - Saltados en SAF desde la superficie: `save_image` (Mobile pasa
    `skipNativeSave` con raíz SAF), `read_pages_cached`/`graph_links` (solo
    bóvedas locales con `VaultCacheState`), `open_note_with_default_app` (stub
    en móvil).
  - Solo de escritorio (no alcanzables en la APK): `pdf_*`,
    `read_note_created_times`, `resolve_image_path`, `delete_unused_attachments`
    y el panel de backlinks (`find_backlinks_page`).
  - Resuelto (2026-12-05): se quitaron los `_vault_path` muertos de
    `read_pages_cached`/`graph_links`, y `migrateLegacyRevisions()` se salta en
    SAF (conserva `localStorage`; Mobile no muestra historial de páginas).
    `write_page_revisions` queda como operación de escritorio.
- **Mazos por archivo en SAF (2026-12-05):** los mazos viven en
  `.sinnotas/flashcards/decks.<id>.json` (un registro por mazo con su FSRS y,
  si se borró, `deletedAt`) más el legacy `decks.json` de solo lectura. La
  lectura los lista con `list_internal_files` (en SAF sale del índice
  `self.files`) y el frontend fusiona por id/`updatedAt`/lápidas, así que una
  copia de conflicto del sincronizador se integra en vez de perderse. Guardar,
  renombrar o borrar un mazo reescribe **solo su archivo** con
  `write_flashcard_deck_file` (ruta fija validada en Rust, MIME
  `application/json`); nunca se borran archivos.
- **Archivos internos como datos:** las líneas de `review-ring.txt` y los
  campos de mazos se validan como texto plano (ids sin caracteres de control,
  fechas ISO, nombres/títulos acotados). Un payload inyectado se rechaza o
  queda como texto inerte; no hay `eval`/`new Function` sobre contenido de
  archivos.

## 5. Cierre

Si se tocó código: `npx tsc --noEmit`, `npm test`, tests de Rust
(`cargo test --manifest-path src-tauri/Cargo.toml --lib`), `npm run tauri android build -- --apk --debug
--target aarch64`, instalación y reproducción en el móvil con `logcat`, más
`node scripts/check-doc-drift.mjs` y `git diff --check`. Actualizar `Estructure` y las skills citadas en
`mantenimiento-skills/references/SINCRONIZACION.md` en el mismo cambio.

## 6. Relación con otras skills

- `fsrs7-audit`: algoritmo, pesos y snapshots FSRS; esta skill no modifica el motor.
- `tauri-desktop`: CSP, ACL, comandos e IPC generales; esta skill se centra en el flujo SAF/Mobile.
- `calidad-pruebas` (`references/VERIFICACION-MANUAL.md`): matriz de escritorio y comprobación visual; aquí el foco es `adb` y Android.
- `mantenimiento-skills`: altas, bajas y sincronización de la propia skill.
- **Filtro global, límites y suspensión (2026-12-13):** `applyActiveDeckFilter()`
  aplica además la lista blanca/negra global (`readPageScopeSettings` de
  `src/store/flashcard-page-scope.ts`) y los límites diarios del mazo. Las
  tarjetas con `suspended: true` no entran en la cola (`card.suspended`); las
  sanguijuelas sí, marcadas. Tras responder, las demás regiones de oclusión
  del mismo bloque se entierran en la sesión (las básicas y cloze de la misma
  nota no: cada bullet es una tarjeta independiente).

## 7. Permisos y compatibilidad Android 13+ (revisión 2026-12-13)

- `capabilities/android.json` solo añade el scope HTTP del actualizador
  (GitHub Releases y sus hosts de assets). **No hay permisos de
  almacenamiento**: el acceso a la bóveda va por SAF
  (`ACTION_OPEN_DOCUMENT_TREE` + permiso persistible), que es justo lo que evita
  pedir `READ/WRITE_EXTERNAL_STORAGE` en API 33+.
- `tauri.conf.json` fija `minSdkVersion = 33`. El manifest se genera en
  `gen/android` (no versionado): para auditar permisos reales usar
  `adb shell dumpsys package com.sinnotas.desktop | grep -i permission`.
- El plugin android-fs necesita `androidx.documentfile` (§1); se aplica con
  `npm run android:patch` tras cada `android init`.
- Sin `OnBackInvokedCallback`: el botón Atrás conserva el comportamiento por
  defecto; no activarlo sin decidir antes qué hace.
- El permiso SAF de la carpeta debe persistir tras reiniciar la app (probarlo
  en dispositivo; no basta con la emulación web).

- **Cierre de auditoría (2026-12-13):** `setBusy()` deshabilita los botones
  `[data-action='rate']` (con `aria-busy`), porque `rate()` descarta el tap
  mientras persiste. `SafStorage::write_file_truncating()` relee el documento
  tras escribir y lo compara con lo esperado (`verify_written_contents`): un
  proveedor SAF puede aceptar la escritura y dejar el archivo incompleto sin
  devolver error.

- **Ring de deshacer/rehacer (2026-12-13):** ya no se escribe en la bóveda. Vive
  en `app_data_dir()/review/<huella>/ring.json` (comandos
  `read_review_ring_cache`/`write_review_ring_cache`) o en `localStorage` v2 en
  web. `review-ring.txt` solo se importa una vez; su ausencia no es un fallo.

- **Caché de metadatos (2026-12-13):** el `.sinnotas_cache.bin` y su delta se
  guardan en `app_data_dir()/metadata/<huella>/`, no en la bóveda SAF. Si una
  bóveda antigua conserva `.sinnotas/incremental/`, se migra al abrir.

## 8. Editor de nota Mobile (2026-12-17)

El editor completo de nota vive en módulos propios (no en `review-app.ts` a pelo):

| Módulo | Responsabilidad |
| :--- | :--- |
| `src/mobile/page-blocks.ts` (`PageBlocksHost`) | Render de un bullet (`renderNoteBlock`), árbol anidado (`renderNoteBlockTree`), división con Enter (`addBlockAfterBlock`) con guardado diferido, marcadores bullets/lista numerada (`applyNoteListNumbering`, comparte `listNumberingLabels` con Desktop) y callouts (`callout*::`) como caja tintada con icono y título. |
| `src/mobile/page-editor-sheet.ts` | Flujo de la hoja del editor (montar/cerrar, renombrar, refrescar). |
| `src/mobile/language-options.ts` | Opción de idioma activa y aviso de traducciones sin revisar (`showsTranslationWarning`, `syncLanguageNotice`). |
| `src/mobile/contrast.ts` | Contraste WCAG (`bestTextOn`) para el texto del logo sobre el degradado de acento. |

Comportamiento del outliner Mobile (paridad con Desktop):

- **Backspace al inicio** del bullet vacío lo borra y fusiona con el anterior (`deleteOrMergeBlock`); al inicio de uno con texto, se lo lleva al anterior.
- **Suprimir al final** absorbe el siguiente bullet si no tiene hijos.
- **Doble Enter** en un bullet vacío lo **desindenta** (en Mobile no hay Shift para Shift+Tab).
- El título y los bullets se editan **sin caja de campo** (sin fondo, borde ni anillo), también al enfocar.
- La hoja respeta la barra de estado de Android (`--mobile-safe-area-top`) y la cabecera alterna bullets ↔ lista numerada con la misma preferencia que Desktop.
- Imágenes de tarjeta: `src/mobile/card-image-preview.ts` → `isSafeImageUrl()` valida el esquema antes de asignar `img.src` (`http(s)`, `blob:`, `asset:`, `tauri:`, `data:image/…` y rutas locales; rechaza `javascript:`, `vbscript:` y `data:` no-imagen). Pruebas: `card-image-preview.test.ts`.
- KaTeX conserva su layout: el ajuste de texto de la página no debe alcanzar sus spans.

Tests de cierre de esta área: `page-blocks.test.ts`, `page-editor-sheet.test.ts`,
`note-block-render.test.ts`, `language-options.test.ts` y `contrast.test.ts`.
