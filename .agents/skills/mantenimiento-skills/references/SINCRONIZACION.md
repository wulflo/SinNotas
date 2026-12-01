# Sincronización Estructure ↔ skills ↔ código

**Propósito:** que un cambio en el código actualice, en el mismo cambio, el índice técnico
(`references/Estructure.md`) y las skills que lo citan. El índice y las skills son documentación
**derivada**: si el código cambia y ellos no, el siguiente agente toma decisiones con datos falsos.

Regla general: **no se commitea código sin que la documentación derivada esté al día**. Sin commit ni
push sin revisión del usuario (regla vigente de la checklist).

---

## 1. Detector de desvío

```bash
node scripts/check-doc-drift.mjs
```

Comprueba dos direcciones:

| Dirección | Qué detecta |
| :--- | :--- |
| docs → código | Símbolos, rutas, selectores y claves citados en `Estructure.md` o en un `SKILL.md` que ya no existen. |
| código → docs | Archivos de `src/` o `src-tauri/` modificados desde el último commit que tocó documentación y que no aparecen citados en ella. |

Salida: `0` sin desvío, `1` con desvío. `HISTORICAL` contiene las referencias que se documentan
intencionalmente como obsoletas (`[fase7]`, `buildReviewHeatmapSnake`, temas eliminados, etc.).

El detector **no modifica nada**: solo reporta. La actualización la hace el agente siguiendo el
procedimiento de abajo, porque decidir qué símbolo documentar requiere entender el cambio.

---

## 2. Procedimiento al cambiar código

1. **Antes**: consultar la skill `estructure` (§18 para funcionalidad → código) para no duplicar un
   archivo, comando Tauri o clave existente.
2. **Después del cambio**, ejecutar el detector y leer las dos listas.
3. **Actualizar `Estructure.md`** (`.agents/skills/estructure/references/Estructure.md`):
   - Añadir/quitar el símbolo en la sección de su capa (§4 editor, §5 store, §6 vistas, §13 Rust,
     §14 Mobile, §11 UI…). **Nunca copiar números de línea**: buscar por símbolo.
   - Añadir la fila nueva en §18 (funcionalidad → código) y actualizar §15 si cambiaron tests/build.
   - Si un helper desaparece, borrar también su entrada en las skills que lo citen.
   - Actualizar la fecha de «Actualizado» del encabezado.
4. **Actualizar las skills** que correspondan al dominio tocado:

   | Cambio en el código | Sección del índice | Skills a revisar |
   | :--- | :--- | :--- |
   | Outliner, Markdown, oclusiones, FSRS | §4 | `estructure`, `fsrs7-audit`, `calidad-pruebas` |
   | Búsqueda, índices, bóveda grande | §5, §7.4 | `busqueda-incremental`, `vault-performance-guard` |
   | Vistas, flashcards, tarjetas | §6, §7 | `calidad-pruebas`, `diseno-visual`, `verificacion-manual` |
   | UI, CSS, controles, temas | §11 | `estilo-ui`, `diseno-visual`, `traducciones-ui` |
   | Textos visibles / ajustes | §11.1 | `traducciones-ui`, `guia-de-uso` |
   | Tauri, CSP, ACL, IPC, Android | §13 | `tauri-desktop`, `verificacion-manual` |
   | Mobile (review-app, note editor) | §14 | `estilo-ui`, `diseno-visual`, `verificacion-manual`, `traducciones-ui` |
   | Añadir/mover/retirar una skill | — | `mantenimiento-skills` (lista de las 13) |

   En cada skill revisar: frontmatter (nombre + descripción con disparadores), enlaces y scripts,
   ejemplos contra el código actual y que la descripción prometa solo lo que el cuerpo cubre.
5. **Registrar la trazabilidad** en la checklist vigente (actualmente
   `docs/CHECKLIST-CONSOLIDADO.md`): fase, símbolo/ruta tocada y commit/diff. No borrar
   el historial anterior; marcar el punto como histórico si sustituye a otro.
6. **Cerrar** con `npx tsc --noEmit`, `npm test`, `git diff --check` y el detector en verde.

---

## 3. Cómo conectarlo al flujo de trabajo

Hay tres formas de disparar el procedimiento; la recomendada es la **A** y las demás son complementarias.

### A. En el mismo cambio (recomendado)

El agente que edita código ejecuta el detector antes de dar el cambio por terminado. No hace falta
instalar nada: las skills `estilo-ui`, `diseno-visual`, `verificacion-manual` y `mantenimiento-skills`
ya enlazan este procedimiento en su checklist de cierre. Es la única opción que **actualiza** la
documentación, no solo la detecta.

### B. Aviso automático al hacer commit (detección)

Script de hook opcional, no instalado por defecto para no modificar `git config` sin permiso:

```bash
# Instalación (bajo petición del usuario):
git config core.hooksPath scripts/git-hooks
```

`scripts/git-hooks/post-commit` ejecuta el detector y avisa por stderr, sin bloquear el commit ni
hacer push. Útil como red de seguridad cuando se olvida el paso A.

### C. Revisión programada (detección)

Automatización de OpenCode con un prompt que ejecuta el detector y, si hay desvío, aplica el
procedimiento del §2 y reporta el diff sin commitear. Se crea solo si el usuario lo pide.

---

## 4. Estado de esta sincronización

- Última actualización: **2026-12-01**, fase F6.2 (editor de nota Mobile). El índice incorpora
  `renderNoteBlock`, `renderNoteBlockTree`, `addBlockAfterBlock`, `renameCurrentPage`,
  `applyPageFormat`, `renderMobileJournalCalendar`, el calendario `.journal-calendar*` y la nota
  sobre `.block-image-preview-text` (definido solo en `style.css`, no cargado en Mobile).
- El detector se añadió en el mismo cambio que esa actualización; hasta que ese cambio se commitee,
  la comprobación «código → docs» seguirá listando los archivos cambiados desde la última
  reconstrucción del índice (2026-11-30). Es el comportamiento esperado.
