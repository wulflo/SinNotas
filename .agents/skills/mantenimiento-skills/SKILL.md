---
name: mantenimiento-skills
description: Crear y revisar las skills del repo en .agents/skills (frontmatter, descripción que dispara, IDs, enlaces, ejemplos verificables) manteniendo compatibilidad entre agentes y sin duplicar dominios; usar al añadir, mover o auditar una skill.
---

# Mantenimiento de skills — SinNotas

Propósito: que las skills se activen cuando deben, sean ciertas y puedan usarlas otros agentes. **Revisa y reporta**; no reescribas una skill salvo que te lo pidan.

**Origen:** adaptado y fusionado de `review-skill` (paquete `skilld`, licencia MIT) y `skill-authoring` (paquete `dot-skills/.curated`), con las reglas de descubrimiento de OpenCode V2.

## 1. Ubicación e identidad

- Las skills del proyecto viven en `.agents/skills/<id>/SKILL.md`. OpenCode también descubre `.claude/skills` y `.opencode/skills`, pero este repo eligió `.agents` para que cualquier agente las lea; **no recrear `.opencode/skills`**.
- El ID lo da la ruta, no el frontmatter: usar kebab-case en minúsculas que coincida con el directorio (`calidad-pruebas/`, `tauri-desktop/`).
- **Nombres canónicos de superficie**: **Desktop** = editor completo (`src/desktop.ts`); **Mobile** = repaso compacto (`src/mobile/review-app.ts`). No usar «repaso», «APK» ni «flashcards» como sinónimos en documentación nueva; ver `Estructure` §0.3.
- Un directorio con `SKILL.md` es una skill; OpenCode no busca más dentro. Los archivos de apoyo van junto a `SKILL.md` (`references/`, `scripts/`, `LICENSE.txt`).
- No duplicar IDs entre orígenes: en caso de conflicto gana el origen de mayor precedencia y se cargaría una definición distinta de la esperada.

## 2. Frontmatter y descripción

```markdown
---
name: Nombre legible
description: Qué hace y cuándo usarse, con los términos que escribe el usuario.
---
```

- La **descripción manda**: debe nombrar la capacidad y los disparadores (símbolos, rutas, síntomas) e incluir casos negativos si hay solape con otra skill.
- Reglas críticas al principio: el contenido largo puede truncarse; los detalles van a `references/` y se leen solo cuando hacen falta (progressive disclosure).
- Una skill por dominio: si dos se solapan, dividir por etapa/herramienta con palabras clave distintas.
- Preferir español, como el resto de las skills del repo, salvo que el contenido sea referencia técnica literal.

## 3. Revisión de una skill (checklist)

1. Confirmar que `SKILL.md` existe y que el directorio coincide con el ID.
2. Validar frontmatter: campos soportados, valores correctos, descripción en tercera persona.
3. Seguir **todos** los enlaces y scripts; informar de los que falten o estén rotos.
4. Rechazar symlinks, archivos especiales y rutas que salgan del directorio de la skill.
5. Buscar entradas que faltan, resultados ambiguos y caminos de fallo silenciosos.
6. Revisar comandos por alcance destructivo, exposición de credenciales y descargas sin verificar.
7. Contrastar ejemplos con la API o el código del repo. Si hay toolchain, ejecutarlos y marcar cada ejemplo como **ejecutado**, **leído de fuente** o **sin verificar**. Confirmar una afirmación fallida con una segunda prueba antes de reportarla.
8. Señalar repetición, texto que el lector ya conoce y material que debería estar en `references/`.
9. Verificar que el cuerpo cubre todo lo que la descripción promete.

Clasificación: `error` (la skill lleva a un resultado erróneo, fallo o brecha de seguridad), `warning` (el agente actuará mal o el fallo pasa desapercibido), `note` (precisión, estructura, coste de tokens). Dar ruta exacta, línea y corrección directa. No reescribir salvo petición.

## 4. Al añadir una skill al repo

- Comprobar que no existe otra con el mismo ID ni dominio solapado (`ls .agents/skills`).
- Probar el disparo con frases reales del usuario en español, no solo con la ejecución: una skill perfecta que nunca se activa no aporta nada.
- Si la skill se origina en un pack descargado, conservar atribución y licencia (`LICENSE.txt` cuando corresponda) en un apartado «Origen».
- **Antes de actualizar el índice, verificar que no esté marcado como obsoleto** (aviso ⚠️ al inicio de `references/Estructure.md`). Si lo está, reconstruirlo por fases siguiendo `docs/SinNotas.md` antes de añadir entradas encima de datos falsos.
- Actualizar la skill `estructure` (índice técnico en `references/Estructure.md`) con los módulos, símbolos, tests y clave de commit nuevos. El índice **no usa números de línea**: buscar por símbolo. Registrar el cambio en `docs/SinNotas.md` con el commit y el diff. Si un helper desaparece, borrar también su entrada del índice y de las skills que lo citen; si una ruta externa citada ya no existe, sustituirla por una real.
- **Procedimiento completo y detector:** ver `references/SINCRONIZACION.md` y ejecutar `node scripts/check-doc-drift.mjs` antes de cerrar. Comprueba referencias rotas en docs y símbolos nuevos de `src/`/`src-tauri/` que aún no están documentados. Es la forma de que un cambio de código arrastre `Estructure` y las skills en el mismo cambio.
- Verificar con `git diff --check` y `grep -RIn` que no queden referencias a la ruta antigua.
- Las sesiones ya abiertas necesitan `/reload`; las nuevas descubren la skill sola.

## 5. Skills actuales en este repo

`estructure` (índice técnico, con `references/Estructure.md`), `diseno-visual` (crítica visual con evidencia y controles/tokens en `references/CONTROLES.md`), `traducciones-ui`, `guia-de-uso`, `vault-performance-guard` (rendimiento y búsqueda incremental en `references/BUSQUEDA-INCREMENTAL.md`), `fsrs7-audit` (motor FSRS), `tauri-desktop` (configuración/IPC), `mobile` (app Android, SAF y compatibilidad API 33+), `calidad-pruebas` (tests y verificación manual en `references/VERIFICACION-MANUAL.md`), `investigacion-foros` (buscar el patrón en apps similares cuando la causa no se encuentra en código propio), `protocolo-e2e` (matriz de verificación funcional Desktop/Mobile) y esta misma. Doce en total; revisar siempre esta lista al añadir o retirar una skill.

## Referencias

Documentación oficial: <https://opencode.ai/docs/skills> (descubrimiento, precedencia, IDs y frontmatter). Índice local: skill `estructure`. Procedimiento de sincronización: `references/SINCRONIZACION.md` + `scripts/check-doc-drift.mjs`.
