import packageInfo from "../../package.json";
import { translate } from "../i18n";

/** Sección «Acerca de» de los ajustes Mobile. */
export function renderAboutSection(panel: HTMLElement): void {
  panel.replaceChildren();
  const title = document.createElement("h3");
  title.className = "mobile-about-title";
  title.textContent = translate("Acerca de SinNotas");
  const rows = ([
    ["Versión", packageInfo.version],
    ["Creador", "Wulflo (Alonso)"],
    ["Licencia", "MIT"],
  ] as const).map(([label, value]) => {
    const row = document.createElement("div");
    row.className = "mobile-about-row";
    const name = document.createElement("span");
    name.textContent = translate(label);
    const detail = document.createElement("strong");
    detail.textContent = value;
    row.append(name, detail);
    return row;
  });
  // M11: sin subcontenedor `.mobile-about-card`; las filas van directas.
  panel.append(title, ...rows);
}
