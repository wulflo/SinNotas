# Sin Notas User Guide

This guide explains how to use Sin Notas from start to finish: from your first
vault through FSRS review, decks, the productivity panel and the Android build.
It is written for people who use the app, not for people developing it. For the
architecture and internal details, see [SinNotas.md](SinNotas.md).

> Versión en español: [GUIA-DE-USO.md](GUIA-DE-USO.md).

## Contents

1. [What Sin Notas is](#what-sin-notas-is)
2. [Getting started](#getting-started)
3. [The main window](#the-main-window)
4. [The bullet editor](#the-bullet-editor)
5. [Organizing notes](#organizing-notes)
6. [PDF documents and bibliography](#pdf-documents-and-bibliography)
7. [Flashcards and review](#flashcards-and-review)
8. [Decks and note selection](#decks-and-note-selection)
9. [Productivity panel and Pomodoro](#productivity-panel-and-pomodoro)
10. [Settings](#settings)
11. [Sin Notas on Android](#sin-notas-on-android)
12. [Data, backups and sync](#data-backups-and-sync)
13. [Privacy and security](#privacy-and-security)
14. [Common problems](#common-problems)

## What Sin Notas is

Sin Notas is a local-first outliner: your notes are normal Markdown files inside
a folder you choose. On top of those files, the app adds bullet hierarchy, links
between notes, FSRS-7 review cards, a PDF reader, a bibliography, a Kanban
board and a graph of connections.

There is no account, no mandatory cloud and no proprietary database. You can open
the vault with any text editor, back it up with your favorite tool or sync it
with the service you prefer.

## Getting started

### Installing

- **Desktop:** download the installer for the latest release (Windows, Linux or
  macOS) from GitHub.
- **Android:** download the APK and open it with the device's file manager. Sin
  Notas does not install APKs by itself. If you already have a version signed
  with a different key, uninstall the previous one first.

### Choosing the vault

A vault is a folder with `.md` files. On first launch:

1. Press **Select a vault folder** (desktop) or **Choose folder** (Android).
2. Pick an empty folder to start from scratch, or an existing folder with your
   notes.
3. Sin Notas remembers the choice and opens it on later launches.

If the folder is empty, the welcome notes (the seed vault) are created in the
interface language.

On Android the folder is chosen with the system picker (SAF). The app keeps the
read and write permission; if the permission is lost or the folder is moved, a
screen appears so you can choose it again.

### Creating your first note

- **Ctrl/Cmd + K** opens the quick search: type a title and press **Create note**
  to create the page.
- You can also use the **+** button in the sidebar or the context menu.
- The page title is editable and also defines the file name.

### Finding and opening notes

- The sidebar icon tabs are **Recent**, **Pinned** and **Search**;
  **Ctrl/Cmd + K** opens the search panel and focuses the field.
- The sidebar search groups results into **Notes** (title), **Tags** and
  **In page content**, each with its own counter. Tags show how many pages use
  them; tapping one writes `#tag` into the search box and the incremental
  search keeps showing its results.
- The search panel fills the available height and its results scroll inside,
  just like the Recent and Pinned lists.
- Results appear in batches of 10: **Show more pages** and **Show more results**
  append the next batch without clearing the previous ones.
- If a snippet is longer than four lines, **View full block** expands it inside
  the dropdown. Arrow keys and **Enter** still work, and **Esc** closes it.

New notes are saved automatically. Text changes are written to disk with a short
delay so typing is not blocked.

### Vault structure

```text
<your folder>/
├── *.md                        # your notes, plain Markdown
├── assets/                     # images and PDF captures
└── .sinnotas/
    ├── chronos/                # snapshots (version history)
    ├── progress/
    │   ├── reviews/YYYY/MM.txt # anonymous review counters per month
    │   └── focus/YYYY/MM.txt   # focus minutes per month
    └── documents/links.json    # linked PDFs
```

The review undo/redo history does **not** live in the vault: it is a local
device cache (like the card index and the Pomodoro state). An old
`review-ring.txt` or `pomodoro-state.txt` is kept only to be migrated once.

The `.sinnotas/` folder is internal: you can back it up, but you never need to
edit it by hand.

## The main window

### Sidebar

- Lists the vault pages and lets you create, search, rename and delete them.
- Shows up to **20 recent pages**; when there are no pinned or recent pages it
  shows a hint to open a page. For the full list, use the **All pages** icon in
  the navigation grid.
- A page's context menu is text-only: open, rename, copy `[[...]]` link,
  pin/unpin and delete. Pinned pages stay at the top and remain pinned after
  closing and reopening the app: they are stored as `pinned:: true` and
  `pinned-at::` in the `.md` file's frontmatter.
- **Ctrl/Cmd + B** collapses or expands it.
- On desktop you can drag its edge to change the width.
- The context menu of a note offers rename, delete, open history and other
  actions.

### Top bar

Shows the breadcrumb of the open note, the navigation history (back/forward), the
search bar, the compact Pomodoro timer and the Settings entry point. On Android it
adapts to the status bar and the system navigation bar.

### Views

- **Editor:** the main outliner.
- **Journals:** calendar and daily notes.
- **Flashcards:** review and card explorer.
- **Graph:** map of connections between notes.
- **Tasks:** Kanban board.
- **All pages:** full list with sorting and dates.
- **Bibliography:** source manager.
- **Documents:** PDF library and reader.

Each view keeps its state when you switch between them.

### `{{query ...}}` blocks

Write `{{query ...}}` in a bullet to list matching pages: free text (title or
content), `link:Title`, `tag:tag` or `prop:key=value` (also `prop:key` for pages
where the property is non-empty). While typing inside the query a menu suggests
properties, values and titles, with its own search box and at most 8
suggestions. A freshly created block does not dump the whole vault: it shows a
guide with **Title / Property / Link**. Results expand with **Show more**.

### Large vaults

- `{{query ...}}` blocks show at most 10 results; **Show more** expands the list.
- Backlinks and snapshot history are shown 50 at a time with a **Show more** button.
- The web demo caps the review journal at 4 MB (localStorage); the desktop app uses monthly shards and has no such limit.

### Focus

The **Focus** button in the Flashcards view hides the header and the rest of
the distractions so you can review full screen. Press it again to exit. On
Android the full editor keeps the same behavior.

## The bullet editor

### Basic writing

- **Enter** splits the bullet at the cursor or creates the next one.
- **Shift + Enter** inserts a line break inside the same bullet.
- **Tab** and **Shift + Tab** indent and outdent.
- **Ctrl/Cmd + A** selects all the content of the bullet you are writing in
  and **Ctrl/Cmd + E** selects all bullets on the note.
- Hold the left mouse button on a bullet's handle and drag to move it together
  with its whole hierarchy; drop it on another bullet to place it before, after
  or inside it.
- Select several bullets by clicking and dragging, or with **Shift** and drag, to
  copy, cut, move or delete them as a block. Dragging the handle of a bullet that
  is already selected moves the whole group while keeping its order.

### Formatting

- Select text and use the format menu: bold, italic, underline, strikethrough,
  highlight, code and colors.
- The bullet context menu applies H1–H6 under **Heading** and removes them with
  **Remove heading**. **Clear formatting** also removes the heading.
- **Ctrl/Cmd + B**, **I** and **U** apply bold, italic and underline.
- Links between notes are written as `[[Note title]]`.
- `#tag` labels appear as a pill using the accent color.

### Slash commands

Type `/` at the start of a bullet to open the command menu. From there you can
insert:

- H1–H6 headings,
- Markdown tables,
- images,
- tasks,
- basic cards (`#card`),
- Cloze gaps (`==text==`) and individual cloze deletions (`{{text}}`, `{{c1::text}}`, `{{cloze text}}`),
- image occlusions.
- queries and colors.

### Tables

Click a cell to select it: a toolbar with initial buttons (`+F`, `+C`, `↑F`, …)
appears (hover for the full description). Formatting (bold, italic, underline,
strike, code, cloze and clear formatting) applies **only to the selected cell**,
not to the whole table. You can add/remove rows and columns, reorder them by
dragging and use the cell's context menu. The top-left corner border uses the
same accent variant as the other cells; only the selected cell stands out.

Changes are saved to the Markdown source of the page.

### Images

- Paste an image from the clipboard or insert it from the menu.
- Images are stored in `assets/` and referenced from the note.
- Formats: PNG, JPG/JPEG, WebP, SVG, GIF and BMP.
- You can resize an image and open the occlusion editor from it.

### Searching inside a note

**Ctrl/Cmd + F** opens the note search bar. **Enter** and **Shift + Enter** move
through the matches; **Escape** closes the search. Floating buttons jump to the
start or the end of long notes. The second row replaces text: **Replace**
changes the current match and **All** changes every match; **Aa** matches case
and **Word** restricts the search to whole words.

### History and export

- **Version history** saves and restores page snapshots.
- **Export** downloads the current note as plain `.txt` text.

### References side by side

The arrow in the top bar opens the **References** panel next to the editor (on
narrow windows it moves above the note, inside the same scroll): the connected
notes graph plus up to two reference notes.

- Pick each reference with its own search box.
- Double-click (or press Enter on) a reference block to edit it in place with
  the general editor's model: Enter splits the bullet, Tab nests it, Backspace
  merges it, and text is saved to the vault. The panel stays visible.
- Drag the left edge to resize the panel (or use the arrow keys when the handle
  is focused); the width is remembered between sessions.
- The graph's chevron collapses and restores it; the header's × closes the
  panel.

## Organizing notes

### Journals

The **Journals** view shows a calendar. Press a day to create or open its daily
note. Journals are normal notes: you can link them, tag them and turn them into
cards.

### All pages

Lists every note with its title and last modification date; both headers are
sortable. Above the table there is a compact bar on the left: **New note**,
**Filter by properties** and **Columns** (show/hide columns) next to a short
search box with soft corners. **New note** creates a page carrying the active
filter's properties so it stays visible under that filter.
Property filters use a search box with paged results: type to find a property
and press **Show more properties** when there are many.
Each row has a selection checkbox: with several marked, **Add property (N)**
applies a YAML property to all of them at once, and **Export (N)** combines the
selected notes into a single `.txt` (each note keeps its title). With fewer
than 100 selected notes a multi-column dialog lets you reorder them by dragging
(drop on another to swap; hold **Shift** to place it below); with 100 or more the
export is alphabetical. The button shows the preload progress
(“Exporting… N/M”) and works in batches, so a vault with thousands of notes
does not block the interface.

The row context menu offers **Convert to template** (the note moves to
`templates/` and the row shows a **P**), **Template collection…** (a
`template-collection` frontmatter property) and **Remove from templates**
(returns it to the notes root). Templates are inserted from the editor with
**Insert template**: in the text menu, by typing `/`, or with **Alt+P**
(configurable in Settings › Shortcuts). Picking one clones its bullet tree,
keeping its hierarchy.

You can also insert **callouts** (boxes with an icon, title and color) from the
text menu: **Insert › Insert callout** or with **Alt+K** (configurable). The
picker lists built-in types and the ones you create: pick one to apply it to the
current bullet, or create a new one with a name, vector icon and color. Created
callouts can be deleted from the picker itself; built-in ones cannot. To remove
it from a bullet, open the picker and use **Remove callout**.
Click **+** to add a YAML column: choose the property and its type (**Text** or
**Checklist (yes/no)**; checklists are edited with a checkbox). Edit values in
the cells; they are saved to each page's frontmatter.
Created property columns can also be sorted alphabetically by clicking their
header: the cycle is off → A→Z → Z→A → off, and pages without a value go last.
The **Columns** menu also hides or shows active properties without deleting
them; the header **×** does remove the column from the view. The **Actions**
column exports the page as text or deletes it. The properties icon in each row
still lets you edit the full YAML frontmatter. Filters support nested groups:
each group chooses whether **all** or **any** of its conditions must match, and
groups can be combined. Each condition can be duplicated, reordered (↑/↓) or
removed, and the **Matches (regex)** operator validates the pattern and shows
the error next to the field when it is invalid.

The dialog opens from the funnel button and has a sidebar with **Views** and
**Saved filters**:

- Edits happen in a draft: **Apply** commits them to the table and **Cancel**
  (or clicking outside / Escape) discards them; **Discard changes** reverts the
  draft to the state at open without closing the dialog.
- **Save filter** stores the current combination as a named filter independent
  of any view; you can load or delete it from the list.
- **Save view** updates the loaded view and **Save as new** creates one; both
  remember their conditions and the saved filters they include.
- When editing a saved filter used by several views, you are asked whether to
  apply the changes to **all views** (updates the shared filter) or **only this
  view** (copies the conditions into that view and leaves the shared filter
  untouched).

Filters, views and columns are saved in the view's local configuration.

### Graph and concept map

- The graph draws the connections created by wikilinks.
- Click a node to preview its content, drag it to move it and double-click to
  reset the view.
- The wheel zooms, and the right or middle button pans the canvas.
- From a note you can open the **concept map**, which turns its bullets into a
  navigable diagram.
- In the graph settings you can create color groups by title text and tune the
  simulation forces.

### Kanban

The **Tasks** view has pending, in progress and completed columns. Drag cards
between columns to change their state. You can hide completed cards and add tasks
to the daily note.

## PDF documents and bibliography

### Documents

- The library lists the PDFs in the vault and opens them with the native reader.
- You can link an external PDF without copying it, or import it into
  `assets/pdfs/`.
- Text is selectable: copy it or insert it as a bullet in the active note.
- Split mode shows the PDF and the note side by side; drag the divider to adjust
  the space and double-click to reset it.
- Drag a rectangle over a page to save a capture in `assets/pdf-captures/`,
  insert it into the note or open the occlusion editor.

### Bibliography

- Each resource uses `bib-*` properties in a note's frontmatter.
- The **Reviewing** status works for books, videos and any other resource type;
  it does not imply reading text.
- You can store local or validated remote cover images.
- Child notes are linked with sanitized wikilinks.
- The **Add resource** button searches by DOI, ISBN-10/13 or keywords.

## Flashcards and review

### Creating cards

A card is born from a bullet. There are three main card types:

1. **Basic with `#card`:** the bullet becomes a card; the answer comes from its
   child bullets (or, if there are none, a link to the page). The `::` separator
   no longer creates cards: it is only used for properties (`key:: value`).
2. **Cloze:** text highlighted with `==...==` is hidden and asked, with all its
   gaps together in a single card per bullet. Each `{{text}}` (also
   `{{c1::text}}` or `{{cloze text}}`) creates its own card: only that deletion
   is hidden and the rest are shown revealed. If a bullet mixes both,
   `==...==` wins and it stays a single card.
3. **Image occlusion:** insert an image and draw rectangular, elliptical or
   polygonal areas to hide parts of it. Each area can have a hint. Select several
   drag from outside the image (or, with the **Select** tool, from anywhere on
   the canvas) to pick several areas. A click sets the anchor, **Shift + click**
   selects the consecutive range and **Ctrl + click** toggles one area; **Ctrl+A**
   selects all and **G** groups. Then choose **Group selection** to ask them
   together as one card (**Ungroup** to split them). In **Mode** choose *hide one,
   guess one* or *hide all, guess one* (*Hide One / Hide All, Guess One*).

You can also use the shortcuts **Alt + R** (create basic card),
**Alt + C** (cloze deletion), **Alt + Shift + C** (individual cloze deletions)
and **Alt + T** (remove markers) with the cursor in a bullet or with
several bullets selected; when there is a selection, the highest-level bullet is
marked. Without a selection, the focused bullet (or the last cursor position) is
used, so the shortcut acts on the bullet you are writing in. `Shift + Tab`
outdents reliably even when the keyboard reports the combination as
`ISO_Left_Tab`. All of these shortcuts appear in the **Flashcards** group of the
shortcuts dialog. `#card` is not added to a bullet that already creates a card
with `==…==`, `{{…}}` or an occlusion: the notice distinguishes that case
from an empty bullet.

You can also select several bullets and use **Create basic card** or **Convert to
flashcard** from the context menu. The **Flashcards** submenu of the text menu
has **Cloze deletion (==...==)** (one card with every gap) and **Individual
cloze deletions ({{...}})** (one card per deletion). To remove the markers
without deleting the content, use **Remove flashcard**.

### Card types

- **Basic:** question and answer.
- **Cloze:** one or more gaps inside a text.
- **Occlusion:** areas of an image that are revealed when you answer.

### FSRS-7

FSRS computes when each card should be seen again based on your history. Each
review stores:

- **Stability:** how long the memory lasts.
- **Difficulty:** how hard the card is for you.
- **Due date:** when it is time to review.
- **History:** last review, number of reviews and learning state.

New cards go through short learning steps (1 and 10 minutes by default) before
entering the review cycle. This avoids misleading initial intervals.

You can cap the daily workload with **New cards per day** and **Maximum reviews
per day** in Settings › Flashcards (0 = no limit). It applies to the active deck,
or to “All pages” when there is none, and subtracts the cards already seen today.

**Leeches** are cards that keep failing. When they reach the threshold (8 lapses
by default, configurable) the page is marked with `leech: true`, a notice appears
and the card stays in the queue flagged in the explorer and while reviewing.
**Reactivate** (or removing the property from the page) clears the mark.

### Review session

1. Open **Flashcards**.
2. Press **Show answer** (or the space bar).
3. Grade it with **Again**, **Hard**, **Good** or **Easy**.
4. The card is rescheduled and the next one appears.

Cards appear **exactly when they are due**, with minute-level precision (not
per day): a card scheduled in 2 or 5 minutes does not show up before that
time. If a grade postpones it (for example **Again** with a 1-minute step),
it only returns to the queue after that time elapses; desktop and mobile
recheck automatically every 30 seconds. New cards go through short learning
steps (1 and 10 minutes by default), so their first due time is exact.

You can undo and redo the last review with the header buttons or the configured
shortcuts. The counter and the progress ring show how many cards are left in the
session.

During a session you can press **Edit card** (**Edit occlusion** for an image
card). Basic cards expose their question and answer; cloze cards open a mini
editor with the card's bullet and its child bullets, preserving indentation;
occlusion cards open the **same native image editor** as clicking an image in the
note editor. Saving keeps FSRS properties and leaves the card in its place in the
queue. Occlusion images fit the available card width without stretching small
images, and revealing the answer leaves no empty separator. If the card hangs
from a parent bullet, its text appears as context truncated to 10 words next to
the containing note; the card grows with its content and there is a single
scrollbar for the whole view.

### Review shortcuts

Keyboard shortcuts are configured in **Settings › Flashcards › Review**. By
default:

- **Space:** show answer.
- **1 / 2 / 3 / 4:** Again, Hard, Good, Easy.
- **Ctrl/Cmd + Z:** undo the last review.
- **Ctrl/Cmd + Y:** redo.

You can also use a gamepad from **Settings › Flashcards › Review › Gamepad**.

### Learning mode

Learning mode (in the mobile view and in the review header) includes cards that
are not due yet and does not save FSRS progress. It is useful for practice
without altering the schedule.

### Card list

The **List** tab lists every card in a table with one card per row, search,
filters by state (new, learning, young, mature, suspended), suspension, leech
and due status, and pagination. Filters combine in nested groups with an
AND/OR connector. The header sorts on click and its columns resize by
dragging the edge (or with the arrow keys when the handle is focused). Clicking
a card opens its context menu: open the note, show the flashcards in their
note, edit it (image cards open the occlusion editor), suspend or reactivate
it, and delete it. **Ctrl/Cmd** or **Shift** selects several cards, and the menu
then offers suspend, reactivate and delete in bulk.

### Statistics and progress

- **Activity:** annual snake of reviews: one row per month, one square per day, with curves joining the ends of each row. It keeps the five intensity levels; February 29 in leap years gets an accent outline and its tooltip identifies it. Hover a square for its date and review count.
  through stages as you review.
- **Pomodoro:** tracked focus time.

You can erase review statistics from **Settings › Advanced › Maintenance**
without deleting the cards.

## Decks and note selection

### Hierarchical decks

Use `→` in a note title to create a hierarchy. For example:

```text
Mental health
Mental health → Anxiety
Mental health → Anxiety → Topic 1
```

In the note selector, checking a parent deck includes all of its child notes. The
search box does not change the selection, and the draft state is preserved while
you navigate between pages.

### Custom decks

- **Settings › Flashcards › General › My decks** lets you create, edit,
  duplicate the selection and delete decks.
- A deck stores an explicit list of notes; a note can belong to several decks.
- Only one deck is active at a time. Decks are stored in the vault and synced;
  the active deck is a per-device preference.
- The deck selector in the Flashcards header changes the active deck without
  opening Settings.

### Notes with cards

The deck creator tree only shows notes that have at least one card. If you create
a new card, the note appears automatically as soon as you open Settings ›
Flashcards; you do not need to restart the app. The selector refreshes its cache
by rescanning only the modified notes.

## Productivity panel and Pomodoro

On desktop, the productivity panel is an **independent section** with its own
button in the sidebar (lightning icon, grouped with **Flashcards**,
**Bibliography** and **Tasks**; **Settings** sits right below it, both at the bottom of the rail),
with two blocks:

- **Pomodoro:** focus and break timer, with start, reset, short break and long
  break. The clock shows `MM:SS` and only adds hours when the stage lasts an
  hour or more; the label uses the full stage name ("Short break" or
  "Long break").
- **Activity:** review heatmap and focus minutes for the day.

The panel is not inside Flashcards; open it from its section button. In focus
mode the panel remains available and scrolls if it does not fit. The **View
statistics** button in its header opens **Settings › Focus › Statistics**
directly.

Pomodoro settings (durations, sessions before the long break, progressive
counter, sound, top-bar glow and pill visibility) are in **Settings › Focus ›
Pomodoro**. In that panel, **Save focus progress** chooses when the seconds of
a focus stage are written:

- **Only when the stage completes** (default): seconds are saved only when the
  stage ends naturally, together with the completed session. Pausing keeps them
  in memory; if you skip, reset or close the app before finishing, that partial
  focus is not saved.
- **Continuous (when paused)**: legacy mode; seconds are written when you pause
  too.

The preference is local to the installation and behaves the same on Desktop and
Mobile. **Settings › Focus › Statistics** accumulates focus minutes and shows
streaks, busiest weekdays/months and the peak review hour, derived from
`.sinnotas/progress/reviews/YYYY/MM.txt`. Focus minutes are logged in `.sinnotas/progress/focus/YYYY/MM.txt` and shown by day, week, month and year.

## Settings

### Appearance

- **Page width:** a percentage of the available width (50–100%, 100% by
  default). It is not a fixed pixel value: Editor, Journals and All pages grow
  with the window; the control is relative to the interface width.
- **Interface language:** automatic (system), Spanish, English, Chinese, Korean or Hindi.
- **Theme:** light or dark.
- **Interface color:** eleven accents.
- **Typography:** Sans, Serif, Mono, Dyslexic or an installed font.
- **Text size:** interface, editor, headings and cards separately.

### Flashcards

- **General:** active deck, deck creation and editing, deck notes.
- **Review:** card order, FSRS (retention, maximum interval, steps and
  parameters), due date recalculation, keyboard shortcuts and gamepad.
### Focus

- **Pomodoro:** timer durations and behavior, sound and glow, and when to save focus (only on completion or continuous when paused).
- **Statistics:** KPI cards and bar charts for reviews and focus by weekday, month and time-of-day (4-hour buckets). The **‹ / ›** arrows change year: only that year's shards are read, without loading the whole history or replacing the in-memory journal.

### Shortcuts

- Change the main shortcuts in this tab: click the combination next to an
  action and press the keys you want; it is saved immediately.
- If the combination is already used by another action (or reserved, such as
  Copy/Paste), it is rejected with a notice; the ↺ button restores the default.
- The **Keyboard shortcuts** dialog always shows the active combinations.
  Review rating keys are configured in **Flashcards › Review**.

### About

- Shows the program version (read from `package.json`), what SinNotas is for,
  its creator (**Wulflo**, Alonso) and the **MIT** license.

### Review data

The three buttons sit together with an explanation: **Clear review statistics** clears only review statistics (not the undo/redo history ring, not Pomodoro, not FSRS); **Delete review history (logs)** clears statistics + ring by scope without backup (not Pomodoro, not FSRS); **Delete focus minute logs** opens a dialog with **Scope**: all years, previous years only (keeps the current year) or current year only.

### Saving

- Lists the notes with active snapshots.
- Shows how many versions they keep and lets you open the history.
- Backups live in `.sinnotas/chronos/` and expire according to the configured
  period.

### Advanced

At the top of this section there is a link to this guide.

- **Updates:** only contacts GitHub when you press the button. On desktop the
  package is verified with the updater signature. On Android this section is not
  shown: the APK is installed manually.
- **Review:** statistics (today's counts, totals and focus minutes), card FSRS
  properties (batch removal, all cards or a single one), centralized flashcard
  removal (with a paged picker of pages/decks and review history). None of these
  actions change the text of your notes.
- **Maintenance:** clear bullet properties, remove unused images, clear cache,
  clean obsolete `.sinnotas` paths, erase review statistics, delete snapshots
  and reload the app.
- **Flashcards:** remove card markers across the whole vault without deleting the
  content.
- Every text in this section is translated to English and Chinese; choose the
  preference in **Appearance › Interface language**.

## Sin Notas on Android

The APK opens in the review experience: question, answer, occlusions, editing the
active block and FSRS grading. From there you can open the full editor to access
journals, Kanban, graph, PDFs and bibliography.

### Choosing and keeping the vault

- The first time, the system folder picker opens.
- Sin Notas keeps the permission between launches.
- **Change vault** opens the picker again.
- If the permission is lost, a screen appears so you can choose the folder again.

### Settings and switching modes

At the bottom of the card there is an always-visible **Settings** button, in
addition to the highlighted row in the side menu. From Settings you can:

- change theme, accent color, text size and language;
- open **Pages and editor** to switch to the full editor;
- change vault, update cards and reload the app.

To return to review mode from the full editor, use the **Back to review** button
in the desktop interface.

### Differences from desktop

- The updater is not shown on Android: updates are downloaded from GitHub and
  installed manually.
- The productivity panel (Pomodoro, activity and progress) is hidden in the
  Android full editor to leave room for notes.
- The status bar and navigation bar are respected through the safe-area bridge.

### Updating the APK

1. Download the new release from GitHub.
2. Open the APK with the file manager.
3. Accept the system installation.

Sin Notas does not download or install APKs by itself.

## Data, backups and sync

- Your notes are `.md` files. Copy the whole folder to back up the vault.
- The internal metadata cache speeds up startup and rebuilds itself if
  missing; it lives in the app data directory, outside the vault. Older caches
  from the vault are moved automatically when it opens.
- To sync between devices, use any file-syncing service. Avoid editing the same
  note on two devices at once.
- Decks, snapshots, review statistics and document links live in `.sinnotas/`
  inside the vault; the undo/redo ring is a local device cache.
- Review statistics are stored per month in `reviews/YYYY/MM.txt` (plain text;
  only the current month is rewritten).

## Privacy and security

- Sin Notas sends no telemetry and creates no accounts.
- The network is only used when you request an update, a bibliography search or
  open an external link.
- Pasted content is sanitized: only safe formats survive.
- Card HTML is escaped and sanitized with DOMPurify before being displayed.
- File paths are validated against the active vault.
- See [PRIVACY_POLICY.md](../PRIVACY_POLICY.md) for the full policy.

## Common problems

**A new card does not appear in the deck creator.**
Open **Settings › Flashcards** after creating it. The list resyncs automatically
by rescanning only the modified notes. If it still does not appear, press **Sync
vault changes** (↻) in the Flashcards header. It syncs the vault and **rebuilds the queue without duplicating pending cards**; **does not reset FSRS** or `due-date`, `last-reviewed`, `interval-days`, `card-s`, `card-d`, review journal. No `appendDueCards` during sync. The counter shows pending without inflating `reviewCards`; `Today`/reviews done is separate.

**A note shows no cards.**
Check that the bullet has `#card`, a `==...==` highlight, `{{...}}` Cloze gaps
or an image occlusion, and that the note is included in the active deck. Remember that an
empty deck means "no notes", not "all".

**The APK does not update from the app.**
This is intentional: the updater is hidden on Android. Download the APK from the
latest release and install it manually.

**I cannot see the productivity panel.**
On desktop, enable the **Productivity panel** switch below the card. In the
Android full editor it is hidden by design.

**The Android vault does not open.**
Choose the folder again from the startup screen or from **Settings › Change
vault** to renew the SAF permission.

**External changes do not appear.**
Sin Notas watches the vault and applies incremental changes. If a change is not
reflected, press **Reload app** in Settings.

---

Back to the [README](../README.md) · Technical guide: [SinNotas.md](SinNotas.md) ·
Spanish version: [GUIA-DE-USO.md](GUIA-DE-USO.md)

### Global page filter and load simulation

In Settings › Flashcards you can decide which pages enter review regardless of the deck: “All pages”, “Whitelist only” or “All except the blacklist”. Tap a page to cycle unmarked → whitelist → blacklist; the blacklist wins when a page is in both.

Next to retention, **Simulate** estimates reviews for the year, peak due backlog and how many days you would exceed your daily limit.
