---
name: Investigación en foros
description: Buscar cómo resuelven un comportamiento o un bug aplicaciones similares (Anki, Logseq, Obsidian, fabric.js) cuando la causa no se encuentra en el código propio; usar al estar atascado depurando interacción de usuario, atajos, selección, scroll o UX, y antes de inventar una solución ad hoc.
---

# Investigación en foros — SinNotas

Propósito: convertir «no funciona y no sé por qué» en un patrón conocido de otra app, adaptado a nuestro código. **Investiga y reporta**; no cambies código de aplicación salvo que te lo pidan explícitamente.

## Cuándo usarla

- La misma interacción funciona en Anki/Logseq/Obsidian y aquí no.
- Llevas dos hipótesis fallidas seguidas (ver `calidad-pruebas` §4) y ya mediste el DOM.
- El problema es de convención de UX (selección múltiple, atajos, agrupación, marquee, scroll) y no de una librería propia.

## Fuentes, en orden

1. **Documentación oficial** del producto (`docs.ankiweb.net`, `docs.logseq.com`, `help.obsidian.md`).
2. **Issues/PRs del repo oficial** (GitHub): el diff suele explicar el *por qué*, no solo el síntoma.
3. **Foros oficiales** (`forums.ankiweb.net`, `discuss.logseq.com`, `forum.obsidian.md`).
4. **Reddit / blogs** como último recurso: contrastar siempre con otra fuente antes de aplicar.

## Método

1. Escribe el comportamiento esperado en una frase con el vocabulario del otro producto (*«Shift+click multi-select, G to group, fabric.js selection rectangle»*).
2. Busca en inglés; traduce el síntoma al término canónico del dominio.
3. Abre la fuente primaria y extrae **el mecanismo**, no el código: qué evento inicia la acción, qué estado se muta, qué atajo la dispara.
4. Compara con nuestro símbolo equivalente (`grep -RIn`) y anota la diferencia concreta.
5. Adapta el mecanismo con tokens propios (`--ls-*`) y sin copiar literalmente código de otra licencia.
6. Confirma con un test que fallaba antes (skill `calidad-pruebas`) y una captura o medida del DOM.

Ejemplo resuelto con esta skill: el cambio de superficie se inspiró en `app.emulateMobile()` / `app.isMobile` de Obsidian (developer docs + hilo `forum.obsidian.md/t/mobile-desktop-toggle-switch/59465`): API en consola que escribe la preferencia y recarga, sin botones en la UI.

## Salida

- Patrón encontrado + URL exacta de la fuente.
- Diferencia con nuestra implementación.
- Cambio propuesto y invariante que lo protege.
- Si la fuente era un foro no oficial, marcar la afirmación como *sin verificar* hasta contrastarla.

## Anti-patrones

- Copiar un modelo de datos ajeno sin comprobar cómo se persiste aquí.
- Creer un modelo de CodeQL/inferencia para silenciar una alerta sin probar que detecta el problema real (caso real: se retiró).
- Cambiar varios archivos a la vez «porque en el foro lo hacen así»: un frente cada vez (checklist de fase).
- Dar por buena una respuesta de IA o Reddit sin abrir el hilo completo.
