import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Window } from "happy-dom";
import { koreanBySpanish } from "./i18n-ko";
import { hindiBySpanish } from "./i18n-hi";
import { describe, expect, it } from "vitest";

/**
 * Guardia de traducciones: todo texto visible del HTML (incluidos title y
 * aria-label) debe tener entrada en los diccionarios inglés y chino.
 * Se excluyen únicamente valores técnicos (combinaciones de teclas, números,
 * unidades y marcadores de Markdown), que no son texto traducible.
 *
 * El HTML se recorre con un parser real: así se ignoran `<style>` y `<script>`
 * sin usar regex de "saneado" sobre un archivo local de confianza (CodeQL
 * interpretaba esos `replace` como saneado HTML incompleto).
 */
const root = fileURLToPath(new URL("..", import.meta.url));
const html = readFileSync(`${root}index.html`, "utf8");
const source = readFileSync(`${root}src/i18n.ts`, "utf8");

function keys(section: string): Set<string> {
  const found = new Set<string>();
  for (const match of section.matchAll(/^  ("(?:[^"\\]|\\.)*"):/gm)) {
    found.add(JSON.parse(match[1]) as string);
  }
  return found;
}

const english = keys(source.slice(source.indexOf("const englishBySpanish"), source.indexOf("const chineseBySpanish")));
const chinese = keys(source.slice(source.indexOf("const chineseBySpanish")));
const korean = new Set(Object.keys(koreanBySpanish));
const hindi = new Set(Object.keys(hindiBySpanish));

const technical = (text: string): boolean =>
  /^[\d\s.,:+\-/°%()*]+$/.test(text) ||
  /Ctrl|Cmd|Alt|Shift|Tab|Del|Backspace|Enter|←|→|↑|↓/.test(text) ||
  /[{}[\]]|::|#card|==|<u>|\*\*|~~|\(\*\)/.test(text) ||
  /^\d+(\.\d+)?\s*(px|em|m|min|d)$/.test(text) ||
  ["Pomodoro", "FSRS-7", "SinNotas", "Sin Notas", "S: 0.4d • D: 5.0", "Sn", "English", "中文",
   "Simple", "assets", "D", "L", "M", "X", "J", "V", "S", "&lt;", "&gt;",
   "&lt;&gt;", "Esc", "Space", "B", "I", "U", "H1", "H2", "H3", "H4", "H5", "H6", "1m 10m",
  ].includes(text);

const VISIBLE_ATTRIBUTES = [
  "title",
  "aria-label",
  "placeholder",
  "aria-description",
  "data-tooltip",
];

function visibleStrings(): string[] {
  const found: string[] = [];
  const window = new Window({ url: "http://localhost/" });
  try {
    window.document.write(html);
    for (const element of window.document.documentElement.querySelectorAll("*")) {
      if (element.tagName === "STYLE" || element.tagName === "SCRIPT") continue;
      // Texto marcado como no traducible a propósito (p. ej. un aviso que habla
      // de la calidad de las traducciones y se muestra solo en inglés).
      if (element.closest("[data-i18n-skip]")) continue;
      for (const node of Array.from(element.childNodes)) {
        if (node.nodeType !== 3) continue; // solo nodos de texto
        const text = (node.textContent || "").replace(/\s+/g, " ").trim();
        if (text) found.push(text);
      }
      for (const attribute of VISIBLE_ATTRIBUTES) {
        const value = element.getAttribute(attribute);
        if (value) found.push(value.replace(/\s+/g, " ").trim());
      }
    }
  } finally {
    window.close();
  }
  return [...new Set(found)].filter(
    (text) => !technical(text) && /[\p{L}]/u.test(text)
  );
}

describe("cobertura de traducciones", () => {
  it("todo texto visible del HTML tiene versión en inglés y china", () => {
    const missing = visibleStrings().filter(
      (text) =>
        !english.has(text) || !chinese.has(text) || !korean.has(text) || !hindi.has(text)
    );
    expect(missing).toEqual([]);
  });

  it("los textos dinámicos del panel de productividad están en los tres idiomas", () => {
    const dynamic = [
      "Focus", "Selección anterior", "punto", "puntos", "pt", "pts", "repaso", "repasos",
      "min de enfoque hoy", "Pausar", "entre", "y",
    ];
    for (const text of dynamic) {
      expect(english.has(text), `falta en inglés: ${text}`).toBe(true);
      expect(chinese.has(text), `falta en chino: ${text}`).toBe(true);
    }
  });

  it("el ajuste de guardado de foco está en los tres idiomas", () => {
    const dynamic = [
      "Guardar el progreso de enfoque", "Solo al completar la etapa",
      "Continuo (al pausar)",
      "En este modo, el foco parcial no se guarda si cierras la app o saltas antes de terminar.",
    ];
    for (const text of dynamic) {
      expect(english.has(text), `falta en inglés: ${text}`).toBe(true);
      expect(chinese.has(text), `falta en chino: ${text}`).toBe(true);
    }
  });

  it("los textos dinámicos del mantenimiento de progreso están en los tres idiomas", () => {
    const dynamic = [
      "Sin archivos corruptos.", "Archivos corruptos:", "Archivos regenerados:",
      "No se pudo completar la detección.", "No se pudo completar la regeneración.",
      "La regeneración repara la sintaxis si los números sobreviven; NO recupera contadores perdidos.",
      "Detectar archivos de progreso corruptos", "Regenerar archivos de progreso",
    ];
    for (const text of dynamic) {
      expect(english.has(text), `falta en inglés: ${text}`).toBe(true);
      expect(chinese.has(text), `falta en chino: ${text}`).toBe(true);
    }
  });

  it("el estado vacío de notas fijadas está traducido", () => {
    expect(english.has("No hay notas fijadas.")).toBe(true);
    expect(chinese.has("No hay notas fijadas.")).toBe(true);
  });

  it("los textos dinámicos de propiedades y filtros están en los tres idiomas", () => {
    const dynamic = [
      "Filtrar por propiedades", "Columnas", "Propiedades",
      "Coincidir condiciones",
      "Todas las condiciones (and)", "Cualquiera de las condiciones (or)", "Propiedad",
      "Operador", "Valor", "Es igual a", "No es igual a", "Contiene", "No contiene",
      "Está vacío", "No está vacío", "Añadir filtro",
      "Selecciona una propiedad y un valor para el filtro.", "Quitar filtro", "Limpiar filtros",
      "Listo",
      "Añadir propiedad", "Arrastra para mover la propiedad",
      "Busca una propiedad o escribe un nombre nuevo.", "Buscar o crear propiedad",
      "Nombre de la propiedad",
      "Escribe el nombre de la propiedad", "Escribe un nombre de propiedad válido.",
      "Esta propiedad ya está en la tabla.", "Quitar columna de la vista",
      "Añadir valor", "Editar valor", "Redimensionar columna",
      "No hay propiedades YAML en esta bóveda.",
      "Las propiedades deben ser un objeto YAML.", "No se pudieron guardar las propiedades YAML.",
      "Añadir grupo de filtros", "Quitar grupo", "Guardar vista", "Eliminar vista",
      "Nombre de la vista", "Todas las notas", "Etiqueta", "Resultados", "Mostrar todos",
      "Se guarda al salir del campo", "Propiedades guardadas.", "El YAML no es válido.",
      "Buscar propiedad o título…", "No hay coincidencias.",
      "Escribe un título, o elige qué buscar:", "Mostrar más", "página", "páginas",
      "Texto", "Casilla",
    ];
    for (const text of dynamic) {
      expect(english.has(text), `falta en inglés: ${text}`).toBe(true);
      expect(chinese.has(text), `falta en chino: ${text}`).toBe(true);
    }
  });

  it("los textos del editor de nota Mobile y las consultas están en los tres idiomas", () => {
    const dynamic = [
      "Renombrar nota",
      "Nombre de la nota",
      "Cerrar nota",
      "Pulsar para editar este bloque",
      "Escribe algo...",
      "Consulta:",
      "No se encontraron resultados",
    ];
    for (const text of dynamic) {
      expect(english.has(text), `falta en inglés: ${text}`).toBe(true);
      expect(chinese.has(text), `falta en chino: ${text}`).toBe(true);
    }
  });

  it("los avisos de flashcards y restauración están en los tres idiomas", () => {
    const toasts = [
      "El bloque principal ya es una tarjeta o está vacío.",
      "Flashcard eliminada; el contenido se conservó.",
      "Tarjeta eliminada; el contenido se conservó.",
      "No se encontró la nota de la tarjeta.",
      "No se encontró el bullet de la tarjeta.",
      "Abrir Repaso",
      "Se conservaron los 17 pesos FSRS 4.5; FSRS 7 usa los valores predeterminados.",
      "No se pudo guardar el historial de repasos.",
      "No se encontraron flashcards con #card, huecos Cloze (==...== o {{...}}) ni oclusiones de imagen en tus notas.",
    ];
    for (const text of toasts) {
      expect(english.has(text), `falta en inglés: ${text}`).toBe(true);
      expect(chinese.has(text), `falta en chino: ${text}`).toBe(true);
    }
  });

  it("los estados del lector PDF están en los tres idiomas", () => {
    const dynamic = [
      "Leyendo la biblioteca de documentos…",
      "No se pudo leer la biblioteca de documentos",
      "El archivo original no está disponible.",
      "Abriendo documento…",
      "No se pudo abrir el PDF",
      "Renderizando página…",
      "No se pudo mostrar la página renderizada.",
      "No se pudo renderizar la página",
      "No se pudo leer el texto de la página",
      "Esta página no tiene texto seleccionable (puede ser un escaneo).",
      "Selecciona texto sobre la página para insertarlo en la nota.",
      "Texto insertado en la nota.",
      "No se pudo insertar el texto",
      "Texto copiado al portapapeles.",
      "No se pudo copiar el texto.",
      "Arrastra sobre la página para capturar una región.",
      "La región es demasiado pequeña. Arrastra un área mayor.",
      "No se pudo preparar la captura",
      "Elige si quieres insertar la captura o crear una oclusión.",
      "Captura insertada. Dibuja las áreas que quieras ocultar.",
      "Captura insertada en la nota.",
      "No se pudo insertar la captura",
      "Enlazando PDF…",
      "PDF enlazado.",
      "No se pudo enlazar el PDF",
      "El enlace se conservará",
      "día.",
      "días.",
      "El enlace se conservará hasta que lo quites manualmente.",
      "No se pudo programar la caducidad",
      "Eliminando documento…",
      "Enlace eliminado. El archivo original no se ha modificado.",
      "PDF eliminado de la biblioteca del vault.",
      "No se pudo eliminar el documento",
    ];
    for (const text of dynamic) {
      expect(english.has(text), `falta en inglés: ${text}`).toBe(true);
      expect(chinese.has(text), `falta en chino: ${text}`).toBe(true);
    }
  });
});
