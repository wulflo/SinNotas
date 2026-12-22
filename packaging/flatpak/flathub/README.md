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

`node-sources.json` y `cargo-sources.json` están commiteados y el workflow de
validación también los regenera. `scripts/flatpak-submission.mjs` los copia al
envío.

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

## Preparar el envío

> **Nota:** el alias `npm run flatpak:submission` está desactivado por ahora en
> `package.json`. El script sigue en `scripts/flatpak-submission.mjs` y se puede
> ejecutar directamente con Node (o reactivar el alias cuando se retome).

```bash
node scripts/flatpak-submission.mjs
```

Genera `packaging/flatpak/submission/` (ignorada por git) con:
- `io.github.wulflo.SinNotas.yml` plano, con la fuente `git` del tag actual,
- `gn.yml`, `pdfium.yml` y `generate_shim_headers.py`,
- metainfo, `.desktop`, icono y las fuentes `*-sources.json`,
- `PERMISSIONS.md` con la justificación de permisos para el PR.

Copia esa carpeta al fork de `flathub/flathub` (rama desde `new-pr`).

## Pendiente antes de enviar

1. Sustituir la fuente `dir` por el tag/commit de la release (lo hace
   `node scripts/flatpak-submission.mjs`).
2. Abrir el PR en `flathub/flathub` contra la rama `new-pr` (título
   `Add io.github.wulflo.SinNotas`). La política de IA de Flathub exige que el
   PR, su descripción y las respuestas a los revisores los escriba el autor, no
   un agente.
