/**
 * Catálogo de la paleta del editor de ecuaciones.
 *
 * Datos puros (sin DOM): cada entrada es un símbolo LaTeX o una plantilla con
 * huecos `#1..#n`. La UI solo sabe pintar categorías y entradas; añadir un
 * símbolo nuevo no requiere tocar el editor.
 */

export type EquationCategoryId =
  | "templates"
  | "structures"
  | "operators"
  | "relations"
  | "greek"
  | "calculus"
  | "functions"
  | "sets"
  | "arrows"
  | "accents"
  | "matrices";

export interface EquationPaletteEntry {
  /** Nombre accesible del botón (clave i18n en español). */
  name: string;
  /** LaTeX a insertar: símbolo o plantilla con `#1..#n`. */
  latex: string;
}

export interface EquationCategory {
  id: EquationCategoryId;
  /** Nombre visible (clave i18n en español). */
  name: string;
  entries: readonly EquationPaletteEntry[];
}

const entry = (name: string, latex: string): EquationPaletteEntry => ({ name, latex });

export const EQUATION_CATALOG: readonly EquationCategory[] = [
  {
    id: "templates",
    name: "Plantillas",
    entries: [
      entry("Cuadrática", "x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}"),
      entry("Pitágoras", "a^2+b^2=c^2"),
      entry("Derivada", "\\frac{d#1}{dx}"),
      entry("Integral definida", "\\int_{#1}^{#2} #3\\,dx"),
      entry("Límite", "\\lim_{#1\\to #2} #3"),
      entry("Serie", "\\sum_{n=1}^{\\infty} #1"),
      entry("Euler", "e^{i\\pi}+1=0"),
    ],
  },
  {
    id: "structures",
    name: "Estructuras",
    entries: [
      entry("Fracción", "\\frac{#1}{#2}"),
      entry("Potencia", "#1^{#2}"),
      entry("Subíndice", "#1_{#2}"),
      entry("Subíndice y superíndice", "#1_{#2}^{#3}"),
      entry("Raíz cuadrada", "\\sqrt{#1}"),
      entry("Raíz n-ésima", "\\sqrt[#1]{#2}"),
      entry("Valor absoluto", "\\left|#1\\right|"),
      entry("Norma", "\\left\\|#1\\right\\|"),
      entry("Binomio", "\\binom{#1}{#2}"),
      entry("Paréntesis", "\\left(#1\\right)"),
      entry("Corchetes", "\\left[#1\\right]"),
      entry("Llaves", "\\left\\{#1\\right\\}"),
      entry("Ángulo", "\\left\\langle{#1}\\right\\rangle"),
    ],
  },
  {
    id: "operators",
    name: "Operadores",
    entries: [
      entry("Más", "+"),
      entry("Menos", "-"),
      entry("Por", "\\times"),
      entry("Entre", "\\div"),
      entry("Más menos", "\\pm"),
      entry("Menos más", "\\mp"),
      entry("Producto punto", "\\cdot"),
      entry("Composición", "\\circ"),
      entry("Suma directa", "\\oplus"),
      entry("Producto tensorial", "\\otimes"),
      entry("Astero", "\\ast"),
      entry("Productorio", "\\prod"),
      entry("Sumatorio", "\\sum"),
      entry("Integral", "\\int"),
      entry("Infinito", "\\infty"),
      entry("Parcial", "\\partial"),
      entry("Nabla", "\\nabla"),
    ],
  },
  {
    id: "relations",
    name: "Relaciones",
    entries: [
      entry("Igual", "="),
      entry("Distinto", "\\neq"),
      entry("Aproximado", "\\approx"),
      entry("Equivalente", "\\equiv"),
      entry("Menor o igual", "\\leq"),
      entry("Mayor o igual", "\\geq"),
      entry("Mucho menor", "\\ll"),
      entry("Mucho mayor", "\\gg"),
      entry("Proporcional", "\\propto"),
      entry("Similar", "\\sim"),
      entry("Congruente", "\\cong"),
      entry("Pertenece", "\\in"),
      entry("No pertenece", "\\notin"),
      entry("Subconjunto", "\\subset"),
      entry("Subconjunto o igual", "\\subseteq"),
      entry("Superconjunto", "\\supset"),
      entry("Intersección", "\\cap"),
      entry("Unión", "\\cup"),
    ],
  },
  {
    id: "greek",
    name: "Griegas",
    entries: [
      entry("alfa", "\\alpha"),
      entry("beta", "\\beta"),
      entry("gamma", "\\gamma"),
      entry("delta", "\\delta"),
      entry("epsilon", "\\epsilon"),
      entry("zeta", "\\zeta"),
      entry("eta", "\\eta"),
      entry("theta", "\\theta"),
      entry("iota", "\\iota"),
      entry("kappa", "\\kappa"),
      entry("lambda", "\\lambda"),
      entry("mu", "\\mu"),
      entry("nu", "\\nu"),
      entry("xi", "\\xi"),
      entry("pi", "\\pi"),
      entry("rho", "\\rho"),
      entry("sigma", "\\sigma"),
      entry("tau", "\\tau"),
      entry("upsilon", "\\upsilon"),
      entry("phi", "\\phi"),
      entry("chi", "\\chi"),
      entry("psi", "\\psi"),
      entry("omega", "\\omega"),
      entry("Gamma mayúscula", "\\Gamma"),
      entry("Delta mayúscula", "\\Delta"),
      entry("Theta mayúscula", "\\Theta"),
      entry("Lambda mayúscula", "\\Lambda"),
      entry("Xi mayúscula", "\\Xi"),
      entry("Pi mayúscula", "\\Pi"),
      entry("Sigma mayúscula", "\\Sigma"),
      entry("Phi mayúscula", "\\Phi"),
      entry("Psi mayúscula", "\\Psi"),
      entry("Omega mayúscula", "\\Omega"),
    ],
  },
  {
    id: "calculus",
    name: "Cálculo",
    entries: [
      entry("Integral", "\\int"),
      entry("Integral doble", "\\iint"),
      entry("Integral triple", "\\iiint"),
      entry("Integral cerrada", "\\oint"),
      entry("Sumatorio", "\\sum"),
      entry("Productorio", "\\prod"),
      entry("Límite", "\\lim_{#1}"),
      entry("Derivada", "\\frac{d#1}{dx}"),
      entry("Derivada parcial", "\\frac{\\partial #1}{\\partial #2}"),
      entry("Nabla", "\\nabla"),
      entry("Delta", "\\Delta"),
      entry("Punto", "\\dot{#1}"),
      entry("Doble punto", "\\ddot{#1}"),
    ],
  },
  {
    id: "functions",
    name: "Funciones",
    entries: [
      entry("Seno", "\\sin\\left(#1\\right)"),
      entry("Coseno", "\\cos\\left(#1\\right)"),
      entry("Tangente", "\\tan\\left(#1\\right)"),
      entry("Cotangente", "\\cot\\left(#1\\right)"),
      entry("Secante", "\\sec\\left(#1\\right)"),
      entry("Cosecante", "\\csc\\left(#1\\right)"),
      entry("Arcoseno", "\\arcsin\\left(#1\\right)"),
      entry("Arcocoseno", "\\arccos\\left(#1\\right)"),
      entry("Arcotangente", "\\arctan\\left(#1\\right)"),
      entry("Logaritmo", "\\log_{#1}\\left(#2\\right)"),
      entry("Logaritmo natural", "\\ln\\left(#1\\right)"),
      entry("Exponencial", "e^{#1}"),
      entry("Máximo", "\\max\\left\\{#1\\right\\}"),
      entry("Mínimo", "\\min\\left\\{#1\\right\\}"),
      entry("Determinante", "\\det\\left(#1\\right)"),
    ],
  },
  {
    id: "sets",
    name: "Conjuntos y lógica",
    entries: [
      entry("Para todo", "\\forall"),
      entry("Existe", "\\exists"),
      entry("No", "\\neg"),
      entry("Y lógico", "\\land"),
      entry("O lógico", "\\lor"),
      entry("Implica", "\\Rightarrow"),
      entry("Equivale", "\\Leftrightarrow"),
      entry("Se deduce", "\\vdash"),
      entry("Modela", "\\models"),
      entry("Vacío", "\\emptyset"),
      entry("Naturales", "\\mathbb{N}"),
      entry("Enteros", "\\mathbb{Z}"),
      entry("Racionales", "\\mathbb{Q}"),
      entry("Reales", "\\mathbb{R}"),
      entry("Complejos", "\\mathbb{C}"),
    ],
  },
  {
    id: "arrows",
    name: "Flechas",
    entries: [
      entry("Derecha", "\\rightarrow"),
      entry("Izquierda", "\\leftarrow"),
      entry("Doble", "\\leftrightarrow"),
      entry("Implica", "\\Rightarrow"),
      entry("Se implica", "\\Leftarrow"),
      entry("Equivale", "\\Leftrightarrow"),
      entry("Arriba", "\\uparrow"),
      entry("Abajo", "\\downarrow"),
      entry("Mapea", "\\mapsto"),
      entry("Larga", "\\longrightarrow"),
      entry("Larga izquierda", "\\longleftarrow"),
    ],
  },
  {
    id: "accents",
    name: "Acentos",
    entries: [
      entry("Vector", "\\vec{#1}"),
      entry("Sombrero", "\\hat{#1}"),
      entry("Barra", "\\bar{#1}"),
      entry("Punto", "\\dot{#1}"),
      entry("Doble punto", "\\ddot{#1}"),
      entry("Tilde", "\\tilde{#1}"),
      entry("Línea superior", "\\overline{#1}"),
      entry("Subrayado", "\\underline{#1}"),
      entry("Llave superior", "\\overbrace{#1}"),
      entry("Llave inferior", "\\underbrace{#1}"),
      entry("Sombrero ancho", "\\widehat{#1}"),
    ],
  },
  {
    id: "matrices",
    name: "Matrices",
    entries: [
      entry("2×2", "\\begin{pmatrix}#1 & #2\\\\#3 & #4\\end{pmatrix}"),
      entry("3×3", "\\begin{pmatrix}#1 & #2 & #3\\\\#4 & #5 & #6\\\\#7 & #8 & #9\\end{pmatrix}"),
      entry("Determinante 2×2", "\\begin{vmatrix}#1 & #2\\\\#3 & #4\\end{vmatrix}"),
      entry("Casos", "\\begin{cases}#1 & #2\\\\#3 & #4\\end{cases}"),
      entry("Sistema", "\\left\\{\\begin{array}{l}#1\\\\#2\\end{array}\\right."),
      entry("Matriz simple", "\\begin{matrix}#1 & #2\\\\#3 & #4\\end{matrix}"),
    ],
  },
];

/** Todas las entradas en orden de catálogo. */
export function allEquationEntries(): EquationPaletteEntry[] {
  return EQUATION_CATALOG.flatMap((category) => [...category.entries]);
}

/** Número de huecos de una plantilla (`#1..#n`). */
export function templateSlotCount(template: string): number {
  let count = 0;
  for (const match of template.matchAll(/#(\d+)/g)) {
    count = Math.max(count, Number(match[1]));
  }
  return count;
}
