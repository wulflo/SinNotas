import type { SeedLanguageOverrides } from "./seed-vault-types";

/** Cadenas de la bóveda semilla en en. */
export const SEED_EN: SeedLanguageOverrides = {
  titles: {
    Diarios: "Journals",
    "Tarjetas de repaso": "Review cards",
  },
  summaries: {
    "rev-w1": "Welcome and essential shortcuts",
  },
  blocks: {
    "b-w1-old":
      "Welcome to SinNotas: Markdown notes, FSRS-7 review and a portable vault.",
    "b-w1":
      "Welcome to **SinNotas**: local Markdown notes with an outliner, FSRS-7 spaced repetition and a portable vault.",
    "b-w2":
      "**Enter** creates or splits bullets; **Tab** and **Shift+Tab** change indentation.",
    "b-w3":
      "Search or create notes with **Ctrl/Cmd+K** and check the shortcuts with **Ctrl/Cmd+/**.",
    "b-w4":
      "Nine views: Editor, Journals, Flashcards, Graph, Kanban, All pages, Bibliography, PDF and Productivity panel.",
    "b-w5":
      "Wikilinks connect notes and feed the graph, backlinks and the derived search and card index.",
    "b-w6":
      "The same vault works on Desktop (full editor) and Mobile (compact review).",
    "b-w7":
      "Cards are rated with **1**, **2**, **3** and **4**; FSRS-7 tunes its 34 weights to your reviews.",
    "b-w11":
      "The productivity panel summarizes Pomodoro and yearly activity as a **quipu**; the year is chosen in Settings → Review.",
    "b-w12":
      "The query command lists notes by title, tag, link or `prop:key=value`, with autocomplete while typing.",
    "b-w13":
      "The graphical equation editor opens from the text menu or with `/` and saves inline `$…$` or block `$$…$$` LaTeX.",
    "b-w14":
      "Settings → Review gathers retention, daily limits, leeches, the global page filter and load simulation.",
    "b-w8":
      "Start with [[Journals]], [[Rust Core]] and [[Review cards]] to tour review and the architecture.",
    "b-w9":
      "Having everything in `.md` files lets you edit your notes ==with any editor== and take them with you. #card",
    "b-w10": "How does SinNotas store your notes? #card",
    "b-w10-a":
      "In Markdown files inside the vault, with no intermediate database.",
    "b-j1":
      "Today's review: check the due cards in [[Review cards]] and pick a deck.",
    "b-j-task1": "TODO Schedule the next review session",
    "b-j-task2": "DOING Review the deck's image occlusions",
    "b-j-task3": "DONE Update the 34 FSRS-7 weights",
    "b-j2":
      "Settings → Review configures target retention, learning steps, maximum interval and the 34 FSRS-7 weights.",
    "b-j3":
      "Each review is saved in `.sinnotas/progress/reviews/YYYY/MM.txt` (monthly stats); the undo history lives in the app's local cache.",
    "b-j4":
      "FSRS-7 uses ==stability==, ==difficulty== and ==retention== to schedule each review. #card",
    "b-j5":
      "Decks group notes by title or folder; architecture details are in [[Rust Core]].",
    "b-j6":
      "On Android the vault folder is kept with ==SAF== across restarts. #card",
    "b-r1":
      "The Rust backend (Tauri v2) reads and writes the vault with atomic persistence and an incremental cache.",
    "b-r2":
      "Notes are parsed once and changes reach the frontend as deltas.",
    "b-r3":
      "The derived card and search index lives apart from the `.md` files, so the whole vault is not scanned on every start.",
    "b-r4":
      "Tauri uses each system's native engine: ==WebView2== on Windows and WebKitGTK on Linux. #card",
    "b-r5":
      "Path validation and the asset protocol scope live in Rust, never only in the interface; `save_image` writes to `assets/`.",
    "b-r6": "Who validates image paths? #card",
    "b-r6-a": "The Rust backend, before opening any vault file.",
    "b-r7": "Related: [[Welcome to SinNotas]] and [[Journals]].",
    "b-f1":
      "Spaced repetition with FSRS-7: basic, cloze and image occlusion cards, organized into decks by note or folder.",
    "b-f2":
      "Cloze gaps are written with ==highlight== directly in the bullet. #card",
    "b-f3": "Which four ratings does FSRS offer? #card",
    "b-f3-a": "Again, Hard, Good and Easy.",
    "b-f4":
      "The 34 FSRS-7 weights are tuned with every review; target retention is chosen in Settings → Review.",
    "b-f5":
      "“Edit card” opens the card's bullet and its children with their indentation; occlusions are drawn in the image editor.",
    "b-f6":
      "The sample image lives in `assets/` and is seeded into the vault; its validation is in [[Rust Core]].",
  },
};
