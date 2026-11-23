// Panneau latéral (détail d'un vol) : un seul pour tout le site, fermé à chaque changement de page.
// Échap ou ✕ le ferment ; le focus revient à l'élément qui l'avait ouvert.

import { byId } from "./dom";

export interface Drawer {
  /** `onDismiss` : appelé seulement quand l'utilisateur ferme le panneau (✕ ou Échap). */
  open(title: string, content: HTMLElement, onDismiss?: () => void): void;
  /** Remplace le contenu d'un panneau ouvert sans déplacer le focus (horloge qui avance). */
  update(title: string, content: HTMLElement): void;
  close(): void;
  isOpen(): boolean;
}

export function createDrawer(): Drawer {
  const root = byId("drawer", HTMLElement);
  const title = byId("drawer-title", HTMLHeadingElement);
  const body = byId("drawer-body", HTMLDivElement);
  const closeBtn = byId("drawer-close", HTMLButtonElement);
  let dismissHandler: (() => void) | undefined;
  let returnFocus: HTMLElement | null = null;

  function close(): void {
    if (root.hidden) return;
    root.hidden = true;
    body.replaceChildren();
    document.body.classList.remove("drawer-open");
    dismissHandler = undefined;
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }

  function dismiss(): void {
    const handler = dismissHandler;
    close();
    handler?.();
  }

  closeBtn.addEventListener("click", dismiss);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !root.hidden && !document.querySelector("dialog[open]")) dismiss();
  });

  return {
    open(text, content, onDismiss) {
      if (root.hidden) {
        const active = document.activeElement;
        returnFocus = active instanceof HTMLElement && !root.contains(active) ? active : null;
      }
      title.textContent = text;
      body.replaceChildren(content);
      body.scrollTop = 0;
      dismissHandler = onDismiss;
      root.hidden = false;
      document.body.classList.add("drawer-open");
      title.focus({ preventScroll: true });
    },
    update(text, content) {
      if (root.hidden) return;
      const top = body.scrollTop;
      title.textContent = text;
      body.replaceChildren(content);
      body.scrollTop = top;
    },
    close,
    isOpen: () => !root.hidden,
  };
}
