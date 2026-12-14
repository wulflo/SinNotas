---
id: protocolo-e2e
name: Protocolo E2E
description: Ejecutar la verificación funcional exhaustiva de SinNotas en Desktop y Mobile - todos los procesos, subprocesos, intermediarios y cada botón - con evidencia, severidades y matriz por superficie; usar antes de una release, tras un refactor grande o cuando se pida probar todo.
---

# Protocolo E2E - SinNotas

Propósito: recorrer **todas** las funcionalidades de la app en sus dos
superficies (Desktop y Mobile) y en sus dos modos (web y nativo), registrando
evidencia de cada comprobación. No sustituye a las pruebas automatizadas: las
usa como base y verifica a mano lo que un test no puede ver (UI, permisos,
persistencia real, SAF, instaladores).

> Esta skill es el **protocolo de ejecución**. `calidad-pruebas` cubre cómo
> escribir/revisar tests y depurar; aquí se enumera qué probar y cómo reportar.

## 1. Entornos

| Entorno | Cómo se levanta | Qué cubre |
| :--- | :--- | :--- |
| Desktop web | `npm run dev` → `http://localhost:1420/` | UI completa sin IPC |
| Mobile web | `npm run dev:mobile` → `http://localhost:1421/` | Superficie Mobile sin SAF |
| Desktop Tauri | `npm run tauri dev` | IPC, ficheros, watcher, ventana nativa |
| Android APK | `npm run tauri android build -- --apk --debug --target aarch64` | SAF, permisos API 33+, ciclo de vida |
| Linux snap | instalador de la release | locale del sistema, sandbox |
| Windows MSIX | instalador de la store | locale del sistema, package identity |

Cada puerto tiene su **propio localStorage y su propia bóveda**: un fallo en
1420 no se reproduce necesariamente en 1421.

## 2. Preparación

1. Haz copia de la bóveda real (o usa una bóveda sintética) - el protocolo
   incluye pasos destructivos.
2. Anota versión, commit, sistema, idioma del sistema y tamaño de pantalla.
3. Deja el almacenamiento limpio para el primer arranque (`localStorage.clear()`
   en el puerto que toque) y repite el arranque en frío.
4. Ejecuta la suite automática antes de empezar: `npx tsc --noEmit`,
   `npm test`, `cargo test --manifest-path src-tauri/Cargo.toml`.
5. Ten a mano: una nota larga, una nota con tabla, una con imagen, una con
   tarjetas de los 3 tipos, una con propiedades YAML y un diario con varios
   bullets. La bóveda semilla ya trae ejemplos.
6. Si pruebas una release instalada, verifica también la actualización.

## 3. Cómo marcar

- `- [ ]` pendiente · `- [x]` pasa · `- [!]` falla · `- [~]` omitido (justificar).
- Una casilla solo se marca con **evidencia**: captura, valor medido
  (`getBoundingClientRect`, `getComputedStyle`, `adb logcat`), o pasos exactos
  reproducibles.
- No se marca un botón por "parece que funciona": hay que hacer clic y ver el
  efecto esperado, incluido el estado deshacer/rehacer cuando exista.
- Cada fallo se registra con: id del protocolo, pasos, esperado, obtenido,
  severidad y entorno.

## 4. Severidades

| Nivel | Significado |
| :--- | :--- |
| S1 bloqueante | No arranca, pierde datos, corrompe la bóveda, no se puede salir. |
| S2 mayor | Una función principal no hace nada o hace lo contrario; sin vuelta atrás. |
| S3 menor | Funciona con un defecto visible o requiere un rodeo. |
| S4 cosmético | Estilo, espaciado, alineación, texto. |

## 5. Orden de ejecución

1. Arranque en frío y bóveda (Desktop, luego Mobile).
2. Navegación y todas las vistas de Desktop.
3. Editor, menús contextuales, autocompletados.
4. Flashcards (repaso y listado), FSRS, mazos.
5. Ajustes completos (7 pestañas) y mantenimiento.
6. Mobile: SAF, repaso, editor completo, hojas y Pomodoro.
7. Transversales: i18n (5 idiomas), accesibilidad, sincronización,
   seguridad, errores y rendimiento.
8. Prueba destructiva final y restauración.

## 6. Referencias

| Archivo | Contenido |
| :--- | :--- |
| [`references/DESKTOP.md`](references/DESKTOP.md) | Checklist de cada vista, control y flujo de Desktop |
| [`references/MOBILE.md`](references/MOBILE.md) | Checklist de la APK, SAF, repaso y editor completo |
| [`references/COMUN.md`](references/COMUN.md) | Matriz transversal: i18n, sync, seguridad, errores, rendimiento, instaladores |
| [`references/INVENTARIO.md`](references/INVENTARIO.md) | Todos los ids de control de `index.html` y acciones Mobile, agrupados por área |

## 7. Mantenimiento obligatorio

`src/e2e-protocol-coverage.test.ts` extrae los ids interactivos de
`index.html` y los `data-action` de `src/mobile/review-app.ts` y falla si
alguno no aparece en este protocolo. Al añadir un botón, un input o una acción:

1. Añádelo a la sección correspondiente de `DESKTOP.md` o `MOBILE.md`.
2. Regenera `INVENTARIO.md` si cambió de área (el test no lo exige, pero es la
   referencia).
3. Si el control abre un proceso nuevo, describe también su subproceso y su
   estado intermedio (cargando, vacío, error, deshacer).

## 8. Cierre

- Repite la suite automática al terminar: `npx tsc --noEmit` y `npm test`.
- `git diff --check`.
- Adjunta la tabla de fallos por severidad y el resumen de omitidos.
- Restaura la bóveda de pruebas y borra los datos temporales.
