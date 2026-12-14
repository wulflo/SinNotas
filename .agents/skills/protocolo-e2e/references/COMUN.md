# Protocolo E2E - Matriz común

Comprobaciones que cruzan Desktop, Mobile y las dos modalidades (web/nativo).
Se ejecutan sobre cada superficie salvo que se indique otra cosa.

## 1. Ciclo de vida de la bóveda

- [ ] Crear bóveda nueva → semilla en el idioma del usuario.
- [ ] Abrir bóveda existente → notas, mazos, propiedades y estadísticas.
- [ ] Cambiar de bóveda → aislamiento total (ni notas ni ajustes de la otra).
- [ ] Renombrar nota y carpeta → enlaces y backlinks se actualizan.
- [ ] Borrar nota → desaparece del árbol, del grafo, de las tarjetas y de Todas
  las páginas; si el IPC falla, vuelve a su sitio.
- [ ] Bóveda en carpeta SAF (Android) y en disco (Desktop) con el mismo resultado.
- [ ] Bóveda corrupta o ilegible → error claro, sin pérdida de la copia buena.

## 2. Persistencia y recuperación

- [ ] Escribir, esperar el debounce y matar la app: el texto está en disco.
- [ ] Guardado con disco lleno / sin permisos: error visible y contenido en
  memoria intacto.
- [ ] Archivo de progreso corrupto: se informa y se puede regenerar.
- [ ] Ring de deshacer corrupto: no bloquea el repaso.
- [ ] Snapshot/restore devuelve la versión exacta.
- [ ] Exportar `.txt` e importar el contenido de vuelta.
- [ ] Copia de la bóveda completa → restaurar en otra carpeta → todo funciona.

## 3. Sincronización entre dispositivos

- [ ] Editar en Desktop y sincronizar en Mobile: los cambios llegan sin
  reiniciar (o al refrescar).
- [ ] Editar en Mobile y volver a Desktop: ida y vuelta.
- [ ] Cambios externos (otra app/sincronizador) se detectan por el watcher.
- [ ] Editar la misma nota en dos dispositivos a la vez no corrompe el archivo
  (gana el último guardado, con aviso si aplica).
- [ ] Estados compartidos (Pomodoro, mazos, stats) convergen y no se pisan.

## 4. Idiomas (es, en, zh, ko, hi)

Para cada idioma, con `interface-language` o `set-lang`:
- [ ] Barra lateral, headbar y menús.
- [ ] Ajustes: las 7 pestañas y todas sus subsecciones.
- [ ] Editor, propiedades, buscador de la nota y reemplazo.
- [ ] Flashcards: repaso, listado, filtros, menú contextual y estados.
- [ ] Diarios, Todas las páginas, Grafo, Bibliografía, Documentos, Tareas y
  Productividad.
- [ ] Mobile: repaso, mazos, FSRS, notas, tareas, ajustes y Pomodoro.
- [ ] Mensajes de error y toasts.
- [ ] Ningún texto queda en español salvo nombres propios o datos del usuario.
- [ ] La semilla de una bóveda nueva sale en el idioma elegido y sus wikilinks
  resuelven.

## 5. Seguridad

- [ ] Pegar HTML con `<script>`, `<img onerror>` o `javascript:` en el editor y
  en un campo de propiedad: se sanea y no ejecuta.
- [ ] Un enlace externo solo abre http(s)/mailto permitidos.
- [ ] Rutas con `..`, absolutas o URIs se rechazan en imágenes, PDF y notas.
- [ ] Un archivo de progreso manipulado con líneas gigantes/control chars se
  rechaza sin bloquear.
- [ ] El CSP no se relaja al añadir una vista.

## 6. Errores e intermediarios

Probar cada estado intermedio con el backend lento o fallando:
- [ ] Cargando (spinner/texto), vacío, error y de nuevo listo.
- [ ] Doble clic rápido en una acción no la ejecuta dos veces.
- [ ] Una operación en vuelo bloquea la siguiente solo si escribe (revelar,
  abrir menú y navegar siguen disponibles).
- [ ] Cancelar una operación pesada (escaneo, recálculo, importación) deja todo
  consistente.
- [ ] `busy` se libera siempre, también tras error.

## 7. Accesibilidad

- [ ] Navegación completa con Tab/Shift+Tab y foco visible.
- [ ] Escape cierra el elemento superior; Enter/Espacio activa.
- [ ] Los iconos-botón tienen `aria-label` y título.
- [ ] Los modales atrapan el foco y lo devuelven al cerrar.
- [ ] Con zoom de texto alto la UI no se rompe.

## 8. Rendimiento

- [ ] Bóveda grande: arranque caliente, abrir vista, buscar y abrir nota dentro
  de los presupuestos de la skill `vault-performance-guard`.
- [ ] 10.000 tarjetas: abrir Flashcards, filtrar y ordenar sin congelar.
- [ ] 3 M de tarjetas (si hay índice): consulta de ventana < 50 ms, binario
  ≤ 256 MB, RAM < 300 MB.
- [ ] Listas grandes virtualizadas: solo se montan las filas visibles.
- [ ] Sin fugas: heap estable tras abrir/cerrar vistas y hojas.

## 9. Instaladores y actualización

- [ ] **Linux snap**: instala, respeta `LANG` del usuario (5 idiomas), accede a
  la carpeta de la bóveda y persiste los datos entre reinicios.
- [ ] **Windows MSIX**: instala, respeta el idioma de Windows, abre bóvedas
  locales y conserva los datos tras actualizar.
- [ ] **APK**: instala en Android 13+, mantiene el permiso SAF tras reiniciar y
  no pierde datos al actualizar.
- [ ] Actualizador: consulta, verifica firma/hash, descarga e instala; cancelar
  no rompe la instalación actual.

## 10. Evidencia y cierre

- [ ] Cada fallo tiene id de protocolo, pasos, esperado, obtenido, severidad y
  entorno.
- [ ] Las capturas o medidas están adjuntas.
- [ ] Los omitidos están justificados (p. ej., hardware ausente).
- [ ] Bóveda de pruebas restaurada y datos temporales eliminados.
