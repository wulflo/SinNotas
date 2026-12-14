import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Normaliza CRLF: en Windows el checkout puede traer \r\n y las regex de
// layout esperan \n (en CI con LF pasaban).
const readNormalized = (relative: string): string =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8").replace(
    /\r\n/g,
    "\n"
  );
const css = readNormalized("../src/style.css");
const html = readNormalized("../index.html");

describe("topbar de Desktop", () => {
  it("el nombre de la nota y su contenedor con borde están ocultos", () => {
    expect(css).toMatch(/\.headbar-page-breadcrumb\s*\{[^}]*display:\s*none/m);
  });

  it("nota seleccionada sin barra izquierda y paginación sin contenedor", () => {
    expect(css).toMatch(/#app \.vault-tree-page\.active \{[^}]*box-shadow:\s*none/m);
    expect(css).toMatch(/#app \.headbar \.nav-history \{[^}]*border:\s*0/m);
  });

  it("los botones de inicio/final imitan la paginación de la topbar", () => {
    expect(css).toMatch(/\.note-scroll-nav-button \{[^}]*width:\s*28px[^}]*border:\s*1px solid color-mix\(in srgb, var\(--ls-accent\) 48%/m);
    expect(css).toMatch(/\.note-scroll-nav-button \{[^}]*border-radius:\s*var\(--ma-radius-md\)/m);
    expect(css).toMatch(/\.note-scroll-nav \{[^}]*border:\s*0/m);
    expect(css).toMatch(/\.note-scroll-nav \{[^}]*background:\s*transparent/m);
  });

  it("sidebar principal y topbar usan el estilo de la sidebar de Ajustes", () => {
    const border = /border:\s*1px solid color-mix\(in srgb, var\(--ls-accent\) 48%, var\(--ls-border-color\)\)/;
    expect(css).toMatch(new RegExp(String.raw`#app \.sidebar-nav \.nav-item,[\s\S]*?#app \.headbar \.window-controls \{[^}]*${border.source}`, "m"));
    expect(css).toMatch(/#app \.sidebar-left\s*\{[^}]*border-right:\s*1px solid var\(--ls-border-color\)/m);
    expect(css).toMatch(/#app \.vault-tree-page\.active\s*\{[^}]*box-shadow:\s*inset 3px 0 0 var\(--ls-accent\)/m);
  });

  it("sidebar y topbar comparten una superficie neutra, sin tinte de acento", () => {
    expect(css).not.toMatch(/--ls-accent-surface/);
    expect(css).toMatch(
      /\.sidebar-left \{\n\s*background: var\(--visual-prefix-bg\)/m
    );
    expect(css).toMatch(/\.sidebar-footer\s*\{[^}]*border-top:\s*0/m);
    expect(css).toMatch(
      /#app \.sidebar-left\s*\{[^}]*background:\s*var\(--visual-sidebar-bg\)/m
    );
    expect(css).toMatch(
      /#app \.sidebar-nav\s*\{[^}]*background:\s*var\(--visual-sidebar-bg\)/m
    );
  });

  it("al colapsar la sidebar conserva el rail y oculta el panel", () => {
    expect(css).toMatch(
      /#app \.sidebar-left\.is-collapsed\s*\{[^}]*flex-basis:\s*var\(--ls-sidebar-rail-width\)[^}]*width:\s*var\(--ls-sidebar-rail-width\)/m
    );
    expect(css).toMatch(
      /#app \.sidebar-left\.is-collapsed > :not\(\.sidebar-nav\):not\(\.sidebar-resizer\):not\(\.sidebar-corner-toggle\)\s*\{\s*display:\s*none/m
    );
    expect(css).toMatch(
      /#app \.sidebar-left\.is-collapsed \.sidebar-nav\s*\{[^}]*width:\s*var\(--ls-sidebar-rail-width\)/m
    );
  });

  it("los iconos del rail tienen más espacio y borde de acento con superficies neutras", () => {
    expect(css).toMatch(
      /#app \.sidebar-nav \.nav-item\s*\{[^}]*width:\s*var\(--ls-control-height-md\)[^}]*padding:\s*4px[^}]*border:\s*1px solid var\(--ls-accent\)/m
    );
    expect(css).toMatch(
      /#app \.sidebar-nav \.nav-item\.active\s*\{[^}]*background:\s*var\(--visual-sidebar-bg\)/m
    );
    expect(css).toMatch(
      /#app \.sidebar-panel-tab\.active\s*\{[^}]*background:\s*var\(--ls-accent\)/m
    );
    expect(css).toMatch(
      /#app \.vault-tree-page\.active\s*\{[^}]*background:\s*var\(--ls-bg-hover\)/m
    );
  });

  it("el encabezado del rail llega a la esquina y conserva el toggle al colapsar", () => {
    expect(css).toMatch(
      /#app \.sidebar-nav::before\s*\{[^}]*height:\s*var\(--ls-headbar-height\)[^}]*border-bottom:\s*2px solid/m
    );
    expect(css).toMatch(
      /#app \.sidebar-corner-toggle\s*\{[^}]*position:\s*absolute[^}]*left:\s*calc\(\(var\(--ls-sidebar-rail-width\) - var\(--ls-control-height-md\)\) \/ 2\)/m
    );
    expect(css).toMatch(/#btn-toggle-sidebar\s*\{\s*display:\s*none/m);
    expect(css).toMatch(
      /body\.mobile-full-editor #btn-toggle-sidebar\s*\{\s*display:\s*inline-flex/m
    );
    expect(css).toMatch(
      /body\.mobile-full-editor #btn-toggle-sidebar-corner\s*\{\s*display:\s*none/m
    );
  });

  it("el Pomodoro es un botón de icono con estados de pausa y ciclo cumplido", () => {
    const start = html.indexOf('<button class="btn-icon" id="headbar-pomodoro-clock"');
    const button = html.slice(start, html.indexOf("</button>", start));
    expect(start).toBeGreaterThan(-1);
    expect(button).toContain("<svg");
    expect(button).not.toContain("25:00");
    expect(css).toMatch(/#headbar-pomodoro-clock\.is-paused\s*\{[^}]*var\(--ls-pomodoro-paused-color\)/m);
    expect(css).toMatch(/#headbar-pomodoro-clock\.is-complete\s*\{[^}]*var\(--ls-pomodoro-done-color\)/m);
    expect(css).not.toMatch(/\.pomodoro-time-pill/);
  });

  it("las herramientas de la nota solo aparecen en la vista Editor", () => {
    const inEditor = html.slice(html.indexOf('class="btn-icon note-toolbar-action"'));
    expect(inEditor).toContain('id="btn-note-find-open"');
    expect(inEditor).toContain('id="btn-split-view"');
    expect(css).toMatch(/\.headbar-actions \.note-toolbar-action \{[^}]*display:\s*none/m);
    expect(css).toMatch(/body\.editor-view-active \.headbar-actions \.note-toolbar-action:not\(\[hidden\]\) \{[^}]*display:\s*inline-flex/m);
    expect(html).toContain('<body class="editor-view-active">');
  });
});

describe("riel de navegación", () => {
  it("agrupa Flashcards, Bibliografía, Tareas y Productividad, con Ajustes al fondo", () => {
    const order = ["nav-flashcards", "nav-bibliography", "nav-kanban", "nav-productivity"];
    const positions = order.map((id) => html.indexOf(`id="${id}"`));
    expect(positions.every((position) => position > -1)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(html.indexOf('id="btn-settings-toggle"')).toBeGreaterThan(
      html.indexOf('id="nav-productivity"')
    );
    expect(css).toMatch(/#app \.sidebar-nav #nav-productivity\s*\{[^}]*margin-top:\s*auto/m);
  });

  it("los helpers del riel no quedan recortados y Productividad usa un rayo", () => {
    expect(css).toMatch(/#app \.sidebar-nav\s*\{[^}]*overflow:\s*visible/m);
    expect(css).toMatch(/\.sidebar-nav \.nav-item:focus-visible::after\s*\{[^}]*opacity:\s*1/m);
    expect(html).toMatch(/id="nav-productivity"[\s\S]{0,420}<path d="M13 2 4 14h6l-1 8 9-12h-6z"><\/path>/);
  });
});

describe("paneles de la barra lateral", () => {
  it("Recientes, Fijadas y Buscar son pestañas de icono con etiqueta accesible", () => {
    for (const id of ["sidebar-recent-tab", "sidebar-pinned-tab", "sidebar-search-tab"]) {
      expect(html).toMatch(new RegExp(`id="${id}"[^>]*aria-label="[^"]+"`));
    }
    expect(html).toMatch(/id="sidebar-search-tab"[\s\S]{0,240}<svg/);
    expect(html).not.toMatch(/id="sidebar-recent-tab"[^>]*>Recientes</);
    expect(css).toMatch(
      /#app \.sidebar-panel-switcher\s*\{[^}]*grid-template-columns:\s*repeat\(3,/m
    );
    expect(css).toMatch(/#app \.sidebar-panel-tab svg\s*\{[^}]*stroke:\s*currentColor/m);
  });

  it("la búsqueda vive en su panel y hace scroll como la lista", () => {
    expect(html).toMatch(/id="sidebar-search-panel"[^>]*hidden/);
    expect(html.indexOf('id="sidebar-search-panel"')).toBeGreaterThan(
      html.indexOf('id="sidebar-search-tab"')
    );
    expect(css).toMatch(
      /#app \.sidebar-search-panel \.search-results-dropdown\s*\{[^}]*position:\s*static[^}]*min-height:\s*0/m
    );
    expect(css).toMatch(/#app \.sidebar-search-panel\[hidden\]\s*\{\s*display:\s*none/m);
    expect(css).toMatch(/#app \.sidebar-pages-list\[hidden\]\s*\{\s*display:\s*none/m);
  });
});
