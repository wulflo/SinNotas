# Inventario de controles

Generado a partir de `index.html` (ids de `button/input/select/textarea/a/
details/summary` agrupados por el contexto más cercano) y de los `data-action`
de `src/mobile/review-app.ts`. Sirve de referencia: la cobertura real la exige
`src/e2e-protocol-coverage.test.ts` contra `DESKTOP.md` y `MOBILE.md`.

## Sidebar izquierda

`btn-toggle-sidebar-corner`, `btn-select-vault`, `sidebar-panel-prev`,
`sidebar-recent-tab`, `sidebar-pinned-tab`, `sidebar-search-tab`,
`sidebar-panel-next`, `sidebar-search-input`, `nav-editor`, `nav-journals`,
`nav-graph`, `nav-all-pages`, `nav-pdf`, `nav-flashcards`, `nav-bibliography`,
`nav-kanban`, `nav-productivity`, `btn-settings-toggle`.

## Headbar

`btn-toggle-sidebar`, `btn-history-back`, `btn-history-forward`,
`headbar-pomodoro-clock`, `btn-note-find-open`, `btn-shortcuts`,
`btn-concept-map`, `btn-split-view`, `btn-list-style-toggle`, `btn-open-page-export`,
`btn-export-current-text`, `btn-open-current-with-app`, `btn-page-history`,
`btn-delete-page`, `btn-window-minimize`, `btn-window-maximize`,
`btn-window-close`.

## Editor

`btn-add-bullet`, `btn-note-scroll-top`, `btn-note-scroll-bottom`,
`image-file-input`, `note-find-input`, `btn-note-find-prev`,
`btn-note-find-next`, `btn-note-find-close`, `note-find-replace-input`,
`btn-note-find-replace`, `btn-note-find-replace-all`, `btn-note-find-case`,
`btn-note-find-word`.

## Menú contextual de bloque

`ctx-text-copy`, `ctx-text-cut`, `ctx-text-delete`, `ctx-indent`, `ctx-outdent`,
`ctx-copy-bullets`, `ctx-text-paste`, `ctx-text-paste-plain`, `ctx-text-equation`,
`ctx-clear-format`, `ctx-cloze`, `ctx-cloze-individual`, `ctx-flashcard`, `ctx-remove-flashcard`,
`ctx-insert-template`, `ctx-insert-callout`, `ctx-image-occlusion`, `ctx-clear-heading`, `ctx-clear-color`.

## Panel de referencias

`btn-add-reference-pane`, `btn-close-reference-pane`,
`btn-toggle-reference-graph`.

## Flashcards - Repasar

`tab-flashcard-review`, `tab-flashcard-explorer`, `flashcard-deck-switcher`,
`btn-review-undo`, `btn-review-redo`, `btn-flashcards-refresh`,
`btn-flashcard-focus`, `btn-card-font-decrease`, `btn-card-font-increase`,
`btn-edit-flashcard`, `btn-open-flashcard-settings`, `btn-open-review-settings`,
`btn-show-answer`.

## Flashcards - Listado

`flashcard-explorer-search`, `flashcard-explorer-filters-toggle`,
`flashcard-explorer-prev`, `flashcard-explorer-next`.

## Tareas

`kanban-hide-completed`, `kanban-clean-7d`, `kanban-clean-30d`,
`kanban-todo-prev`, `kanban-todo-next`, `kanban-doing-prev`,
`kanban-doing-next`, `kanban-done-prev`, `kanban-done-next`.

## Páginas

`all-pages-new-note-button`, `all-pages-columns-button`,
`all-pages-property-filter-button`, `all-pages-selection-button`,
`all-pages-export-selection`, `all-pages-search`, `all-pages-view-switcher`,
`all-pages-select-all`, `all-pages-add-column`, `all-pages-prev`, `all-pages-next`.

## Grafo

`btn-toggle-graph-settings`, `btn-graph-show-all`, `graph-preview-close`,
`graph-preview-open`, `btn-close-graph-settings`, `graph-rule-name`,
`graph-rule-color`, `btn-add-graph-color-rule`, `graph-repulsion`,
`graph-link-strength`, `graph-link-distance`, `graph-center-strength`,
`graph-collision-strength`, `graph-velocity-decay`, `graph-node-base`,
`graph-node-connections`, `graph-node-max`, `graph-link-width`,
`graph-link-highlight-width`, `graph-label-zoom`, `btn-reset-graph-settings`.

## Documentos

`pdf-retention`, `pdf-import`, `pdf-prev`, `pdf-next`, `pdf-fit`,
`pdf-toggle-text`, `pdf-capture`, `pdf-current-retention`, `pdf-toggle-editor`,
`pdf-insert-selection`, `pdf-copy-selection`, `pdf-clear-selection`,
`pdf-insert-capture`, `pdf-insert-occlusion`, `pdf-cancel-capture`.

## Productividad

`btn-productivity-stats`, `btn-open-pomodoro-settings`, `btn-pomodoro-toggle`,
`btn-pomodoro-reset`, `btn-pomodoro-skip`, `btn-pomodoro-focus`,
`btn-pomodoro-short-break`, `btn-pomodoro-long-break`,
`btn-open-flashcard-heatmap-settings`.

## Ajustes

### Apariencia

`page-width-slider`, `interface-language`, `btn-theme-switch`,
`system-font-select`, `btn-reset-typography`.

### Flashcards

`flashcard-active-deck`, `btn-flashcard-deck-new`,
`btn-flashcard-deck-edit-active`, `btn-flashcard-deck-delete-active`,
`flashcard-deck-name`, `flashcard-deck-activate-on-save`,
`flashcard-pages-search`, `flashcard-pages-sort`,
`btn-flashcard-pages-select-all`, `btn-flashcard-pages-select-none`,
`btn-flashcard-pages-save`, `btn-flashcard-deck-cancel`,
`flashcard-pages-prev`, `flashcard-pages-next`, `flashcard-review-order`,
`flashcard-fsrs-deck-select`, `flashcard-fsrs-retention`, `btn-simulate-load`,
`flashcard-fsrs-maximum-interval`, `flashcard-fsrs-learning-steps`,
`flashcard-fsrs-relearning-steps`, `flashcard-limit-new`,
`flashcard-limit-reviews`, `flashcard-leech-threshold`,
`flashcard-leech-action`, `flashcard-page-scope`,
`flashcard-page-scope-search`, `flashcard-page-scope-prev`,
`flashcard-page-scope-next`, `flashcard-fsrs-weights`,
`btn-flashcard-fsrs-save`, `btn-flashcard-fsrs-defaults`,
`flashcard-recalc-action`, `flashcard-recalc-anchor`, `btn-flashcard-recalc`,
`flashcard-heatmap-year-setting`, `gamepad-enabled-checkbox`,
`gamepad-controller-type`, `btn-gamepad-detect`, `gamepad-btn-again`,
`gamepad-btn-hard`, `gamepad-btn-good`, `gamepad-btn-easy`,
`gamepad-btn-show-answer`, `gamepad-btn-focus-mode`, `gamepad-btn-undo-review`,
`gamepad-btn-redo-review`, `flashcard-key-again`, `flashcard-key-hard`,
`flashcard-key-good`, `flashcard-key-easy`.

### Enfoque

`pomodoro-focus-duration`, `pomodoro-break-duration`,
`pomodoro-long-break-duration`, `pomodoro-sessions-before-long-break`,
`pomodoro-count-up`, `pomodoro-focus-save-mode`, `pomodoro-show-headbar`,
`pomodoro-sound`, `pomodoro-glow`, `stats-year-prev`, `stats-year-next`.

### Guardado

`btn-open-snapshot-history`.

### Avanzado

`btn-check-updates`, `btn-install-update`, `update-notes-wrap`,
`btn-usage-docs`, `btn-clear-flashcard-stats`, `btn-clear-review-log`,
`btn-clear-focus-log`, `fsrs-clear-target`, `fsrs-clear-search`,
`fsrs-clear-prev`, `fsrs-clear-next`, `btn-clear-fsrs-properties`,
`flashcard-clear-target`, `flashcard-clear-search`, `flashcard-clear-prev`,
`flashcard-clear-next`, `btn-clear-all-flashcards`, `btn-clear-bullet-properties`,
`btn-clean-unused-attachments`, `btn-clear-cache`, `btn-purge-obsolete-paths`,
`btn-trash-refresh`, `btn-trash-empty`, `trash-list`, `trash-status`,
`trash-search`, `trash-prev`, `trash-next`, `trash-page-info`,
`btn-delete-all-snapshots`,
`btn-detect-progress-corruption`, `btn-repair-progress-corruption`,
`btn-reload-app`.

### Overlay

`btn-close-settings`.

## Diálogos y modales

`app-dialog-input`, `app-dialog-scope`, `app-dialog-cancel`, `app-dialog-accept`,
`btn-open-card-in-note`, `btn-close-card-editor`, `card-editor-question`, `card-editor-text`,
`btn-cancel-card-editor`, `btn-save-card-editor`, `btn-close-concept-map`,
`btn-concept-map-zoom-out`, `btn-concept-map-zoom-in`, `btn-concept-map-reset`,
`btn-close-concept-map-node`, `btn-close-shortcuts`, `btn-close-history`,
`btn-snapshot-toggle`, `snapshot-duration-days`, `snapshot-interval-hours`,
`snapshot-limit-enabled`, `snapshot-max-per-day`, `btn-restore-version`,
`btn-close-vault-manager`, `btn-add-vault`.

## Oclusión de imagen

`btn-close-image-occlusion`, `image-occlusion-tool-select`,
`image-occlusion-tool-draw`, `image-occlusion-shape`, `image-occlusion-color`,
`image-occlusion-mode`, `image-occlusion-group`, `image-occlusion-ungroup`,
`image-occlusion-hint`, `image-occlusion-scale-down`,
`image-occlusion-scale-up`, `image-occlusion-rotate-left`,
`image-occlusion-rotate-right`, `image-occlusion-align-left`,
`image-occlusion-align-center`, `image-occlusion-align-right`,
`image-occlusion-align-top`, `image-occlusion-align-middle`,
`image-occlusion-align-bottom`, `image-occlusion-distribute-horizontal`,
`image-occlusion-distribute-vertical`, `image-occlusion-finish-polygon`,
`btn-cancel-image-occlusion`, `btn-save-image-occlusion`.

## Mobile (`data-action`)

`choose-vault`, `vault`, `reveal`, `rate`, `undo`, `redo`, `refresh`, `menu`,
`edit`, `card-font-increase`, `card-font-decrease`, `toggle-learning`, `decks`,
`close-decks`, `new-deck`, `notes-all`, `notes-none`, `notes-prev`, `notes-next`,
`apply-notes`, `close-notes`, `close-fsrs`, `fsrs-defaults`, `save-fsrs`,
`apply-recalc`, `close-occlusion`, `save-occlusion`, `close-page`, `save-editor`,
`cycle-task-status`, `settings`, `set-theme`, `theme-prev`, `theme-next`,
`set-accent`, `accent-prev`, `accent-next`, `set-lang`, `check-updates`,
`install-update`, `reload-app`, `detect-progress`, `repair-progress`,
`clear-review-log`.

## Diarios

El calendario, la lista y los controles de tamaño/paginación se generan en
`src/views/journals-view.ts`; se cubren en `DESKTOP.md` §9.
