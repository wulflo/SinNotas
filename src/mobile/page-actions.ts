/**
 * Acciones de página de Mobile: renombrar la nota abierta y crear una nueva.
 * Extraídas de `review-app.ts` con un `Host` explícito.
 */
import { translate } from "../i18n";
import type { PageData } from "../types";

export interface RenamePageHost {
  getPages(): PageData[];
  getEditingId(): string | null;
  getTitleInput(): HTMLInputElement;
  renamePage(id: string, title: string): Promise<boolean>;
  getVaultPages(): PageData[];
  setPages(pages: PageData[]): void;
  refreshSection(): void;
}

export async function renameCurrentPage(host: RenamePageHost): Promise<void> {
  const input = host.getTitleInput();
  const page = host.getPages().find((candidate) => candidate.id === host.getEditingId());
  const newTitle = input.value.trim();
  if (!page || !newTitle || newTitle === page.title) {
    input.value = page?.title ?? newTitle;
    return;
  }
  const ok = await host.renamePage(page.id, newTitle);
  if (ok) {
    host.setPages(host.getVaultPages());
    input.value = newTitle;
    host.refreshSection();
  } else {
    input.value = page.title;
  }
}

export interface CreatePageHost {
  getPageByTitle(title: string): PageData | undefined;
  createPage(title: string): PageData;
  setPages(pages: PageData[]): void;
  getPages(): PageData[];
  render(): void;
  openSidebarSection(name: string): void;
  openPageEditor(page: PageData): void;
}

/** Crea una nota con nombre único y la abre en el editor. */
export function createNewPageNote(host: CreatePageHost): void {
  const base = translate("Nueva nota");
  let title = base;
  let counter = 1;
  while (host.getPageByTitle(title)) {
    counter += 1;
    title = `${base} ${counter}`;
  }
  const page = host.createPage(title);
  host.setPages(host.getPages());
  host.render();
  host.openSidebarSection("pages");
  host.openPageEditor(page);
}
