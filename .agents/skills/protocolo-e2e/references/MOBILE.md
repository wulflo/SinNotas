# Protocolo E2E - Mobile (Android)

Superficie: `src/mobile/review-app.ts` + `src/mobile/mobile.css` + backend SAF.
Las acciones citadas son `data-action` reales (ver `INVENTARIO.md`).

## 1. Arranque, bóveda y permisos

- [ ] Primer arranque: pantalla de inicio con explicación y botón para elegir
  bóveda (`choose-vault`).
- [ ] Elegir carpeta con `ACTION_OPEN_DOCUMENT_TREE`, conceder el permiso y
  abrir la bóveda.
- [ ] Cerrar la app del todo y volver a abrir: **el permiso SAF persiste** sin
  volver a elegir carpeta.
- [ ] `vault` (chip de la cabecera) muestra la bóveda activa y permite cambiarla.
- [ ] Bóveda sin permiso / carpeta borrada: mensaje claro y opción de volver a
  elegirla (sin crash).
- [ ] `minSdk 33`: la app instala y arranca en Android 13+; no pide permisos de
  almacenamiento.
- [ ] El patch de safe area (`npm run android:patch`) respeta la barra de estado
  y la de navegación en vertical y horizontal.

## 2. Repaso de tarjetas

- [ ] `reveal` muestra la respuesta (botón «Mostrar respuesta»).
- [ ] `rate` con 1-4 califica; tras el tap el botón queda bloqueado mientras
  persiste (`busy`) y no se pierde el repaso.
- [ ] Con una escritura SAF lenta, revelar y abrir el menú siguen respondiendo.
- [ ] `undo` / `redo` deshacen y rehacen; botones deshabilitados sin historial.
- [ ] `refresh` recarga la bóveda desde disco sin perder la tarjeta actual.
- [ ] `menu` abre el menú de la tarjeta; `edit` abre el editor de tarjeta (u
  oclusión).
- [ ] `card-font-increase` / `card-font-decrease` escalan el texto de la tarjeta.
- [ ] `toggle-learning` activa el modo aprendizaje sin modificar el FSRS.
- [ ] Los 3 tipos se ven bien: básica, cloze y oclusión de imagen (máscaras
  alineadas, zoom/pan).
- [ ] Terminar la cola muestra el estado final y reiniciar repone tarjetas.

## 3. Mazos y notas

- [ ] `decks` abre la hoja de mazos; `close-decks` la cierra.
- [ ] `new-deck` crea un mazo; editarlo guarda nombre y notas.
- [ ] Marcar/desmarcar mazos activos actualiza la cola.
- [ ] `notes-all`, `notes-none`, `notes-prev`, `notes-next` seleccionan notas.
- [ ] `apply-notes` aplica la selección; `close-notes` cierra sin guardar.
- [ ] Un mazo vacío significa «ninguna nota», no «todas».

## 4. FSRS

- [ ] `close-fsrs` cierra la hoja.
- [ ] `fsrs-defaults` restaura parámetros por defecto.
- [ ] `save-fsrs` guarda retención, pasos, intervalo máximo y pesos.
- [ ] `apply-recalc` recalcula y muestra progreso; cancelar no deja cambios a medias.
- [ ] Los pesos inválidos se rechazan con mensaje.

## 5. Oclusión de imagen

- [ ] `close-occlusion` cancela sin guardar.
- [ ] `save-occlusion` guarda regiones y vuelve al repaso.
- [ ] Dibujar, agrupar/desagrupar, seleccionar varias, cambiar forma y modo.
- [ ] Guardar y volver a abrir la tarjeta conserva las regiones.

## 6. Editor de página (editor completo)

- [ ] `close-page` y `close-editor` cierran sin guardar; `save-editor` guarda y cierra.
- [ ] Escribir, indentar, añadir/borrar bullets, negritas y enlaces.
- [ ] El autoguardado no revierte ediciones al perder foco.
- [ ] Imágenes: elegir y mostrar; ruta inválida da error visible.

## 7. Tareas

- [ ] `cycle-task-status` recorre por hacer → en progreso → completado.
- [ ] Editar el texto de una tarea y guardar conserva su prefijo de estado.
- [ ] Borrar tarea pide confirmación.

## 8. Pomodoro compartido

- [ ] La píldora abre el panel; iniciar, pausar, reiniciar y cambiar de fase.
- [ ] El reloj coincide con Desktop (mismo estado, heartbeat) y refleja cambios
  del otro dispositivo sin reiniciar.
- [ ] El reloj no muestra horas salvo fases de ≥ 1 h; los descansos salen con
  nombre completo.

## 9. Ajustes Mobile

- [ ] `settings` abre la hoja y vuelve a pulsarlo la cierra (alterna); `close-settings` (× de la cabecera) y el toque en el scrim también la cierran.
- [ ] `set-theme` / `theme-prev` / `theme-next` cambian el tema.
- [ ] `set-accent` / `accent-prev` / `accent-next` recorren los acentos; el activo
  se ve en la muestra.
- [ ] `set-lang` cambia el idioma (es/en/zh/ko/hi) y la UI se actualiza.
- [ ] No quedan textos en español al cambiar de idioma en: repaso, mazos, FSRS,
  notas, tareas, ajustes y Pomodoro.

## 10. Actualización y mantenimiento

- [ ] `check-updates` consulta y muestra versión disponible.
- [ ] `install-update` descarga el APK con progreso y lo deja en Descargas; la
  instalación es manual.
- [ ] `reload-app` recarga sin perder la bóveda.
- [ ] `detect-progress` informa de archivos de progreso corruptos.
- [ ] `repair-progress` regenera solo líneas válidas y dice qué descartó.
- [ ] `clear-review-log` borra por ámbito tras confirmar.

## 11. Ciclo de vida y errores

- [ ] Rotar el dispositivo conserva el estado de la tarjeta.
- [ ] Ir a segundo plano y volver no pierde ediciones ni reinicia la sesión.
- [ ] Botón Atrás: cierra hojas/menús en orden y no sale de la app antes de tiempo.
- [ ] Sin red, la app abre y repasa; solo la actualización falla con mensaje.
- [ ] Un archivo de progreso corrupto no bloquea el repaso (aviso + recuperación).
- [ ] No aparecen `*.txt.json` ni `*.txt (N).json` en `.sinnotas/progress/`.
- [ ] La memoria no crece sin límite al abrir/cerrar hojas repetidamente.

## Nuevas funciones (2026-12-23)

- [ ] **Páginas y diarios**: los botones Páginas / Calendario / Bibliografía
  alternan el panel visible.
- [ ] **Bibliografía en tarjetas**: portada o inicial, tipo, estado, valoración,
  progreso y páginas; una columna en vertical y varias en horizontal; pulsar
  abre el editor de la nota.
- [ ] **Calendario con charts de hábitos**: bajo el calendario se pintan los
  mismos gráficos que Desktop; cambiar de mes no los borra.
- [ ] **Editor de nota**: los callouts (`callout*::`) se ven como caja tintada
  con icono y título.
- [ ] **Papelera**: al arrancar se purga lo que supere los 7 días (datos de la
  app); no hay UI de restauración en Mobile.
