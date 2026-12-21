# Flathub (build desde fuente)

Material para enviar Sin Notas a [Flathub](https://flathub.org). El manifest que
se distribuye hoy en GitHub Releases vive en `packaging/flatpak/` y empaqueta el
`.deb`; este directorio es el del envío a Flathub, que exige **compilar desde
fuente**.

## Archivos

| Archivo | Rol |
| :--- | :--- |
| `io.github.wulflo.SinNotas.yml` | Manifest de Flathub (`type: dir` para CI; en el envío se cambia por el tag git). |
| `io.github.wulflo.SinNotas.desktop` | Entrada de escritorio instalada con el App ID. |
| `flathub.json` | Arquitecturas: solo `x86_64` (PDFium y los binarios de Linux son x86_64). |

`node-sources.json` y `cargo-sources.json` **no se commitean todavía**: los
genera el workflow de validación y deberán commitearse en el envío real.

## Generar las fuentes de dependencias

```bash
pip install --user aiohttp toml flatpak-node-generator
curl -fsSL -o flatpak-cargo-generator.py \
  https://raw.githubusercontent.com/flatpak/flatpak-builder-tools/master/cargo/flatpak-cargo-generator.py

cd packaging/flatpak/flathub
flatpak-node-generator npm ../../../package-lock.json -o node-sources.json
python3 flatpak-cargo-generator.py ../../../src-tauri/Cargo.lock -o cargo-sources.json
```

## Validación en CI

`.github/workflows/flatpak-source.yml` construye este manifest en el contenedor
de Flathub (GNOME 51), pasa `flatpak-builder-lint` y sube el bundle como
artefacto. Se lanza a mano (`workflow_dispatch`) o al tocar estos archivos.

## Pendiente antes de enviar

1. **PDFium desde fuente.** El manifest actual no incluye `libpdfium.so`; el
   build compila, pero el lector PDF no funcionaría en el Flatpak. Flathub exige
   compilarlo desde fuente (hay precedentes que vendorizan PDFium y sus `DEPS`
   como fuentes `git` con GN/Ninja). Es el bloqueo real del envío.
2. Commitear `node-sources.json` y `cargo-sources.json`.
3. Sustituir la fuente `dir` por el tag/commit de la release.
4. Abrir el PR en `flathub/flathub` contra la rama `new-pr` (título
   `Add io.github.wulflo.SinNotas`). La política de IA de Flathub exige que el
   PR, su descripción y las respuestas a los revisores los escriba el autor, no
   un agente.
