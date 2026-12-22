import type { Locale } from "@tableurdb/core";

/**
 * What the page shows when its words could not be loaded: the language
 * catalog is a file of its own, and the network may fail on it. There is
 * then no catalog to translate with, so these sentences live here, in
 * every language the app speaks. Everything else the app says goes
 * through Lingui.
 */
const WORDS: Record<Locale, { text: string; action: string }> = {
  en: {
    text: "TableurDB could not be loaded. Check your connection, then reload the page.",
    action: "Reload the page",
  },
  fr: {
    text: "TableurDB n’a pas pu être chargé. Vérifiez votre connexion, puis rechargez la page.",
    action: "Recharger la page",
  },
  de: {
    text: "TableurDB konnte nicht geladen werden. Prüfen Sie Ihre Verbindung und laden Sie dann die Seite neu.",
    action: "Seite neu laden",
  },
  es: {
    text: "No se ha podido cargar TableurDB. Compruebe su conexión y vuelva a cargar la página.",
    action: "Volver a cargar la página",
  },
  pt: {
    text: "Não foi possível carregar o TableurDB. Verifique a sua ligação e volte a carregar a página.",
    action: "Voltar a carregar a página",
  },
};

/** The little of a document this needs: a test hands a stand-in. */
type Page = Pick<Document, "createElement">;

/** Puts the message and a way to reload in place of the empty page. */
export function showLoadFailure(
  root: Pick<HTMLElement, "replaceChildren">,
  locale: Locale,
  reload: () => void = () => {
    window.location.reload();
  },
  page: Page = document,
): void {
  const words = WORDS[locale];
  const box = page.createElement("div");
  box.setAttribute("role", "alert");
  box.className =
    "flex h-screen flex-col items-center justify-center gap-3 p-6 text-center";
  const text = page.createElement("p");
  text.className = "max-w-md text-sm";
  text.textContent = words.text;
  const button = page.createElement("button");
  button.type = "button";
  button.className =
    "rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-muted";
  button.textContent = words.action;
  button.addEventListener("click", reload);
  box.append(text, button);
  root.replaceChildren(box);
}

export type AfterFailedLoad = "reload" | "wait" | "leave";

/**
 * What to do when a piece of the app fails to load. A tab opened before an
 * update asks for files the new build no longer has: it is reloaded, once,
 * to get the new page (`reload`), and never in a loop (`leave`). While the
 * server does not answer, restarted or out of the network's reach, a
 * reload would put the browser's own error page in place of the app, and
 * what the screen held would be lost: what takes the piece's place says
 * so, until the server is back (`wait`). A page that has begun to leave may
 * have what it was loading stopped: that piece failed for the navigation,
 * and a reload would take the person back to the page they were leaving
 * (`leave`).
 */
export function afterFailedLoad(input: {
  /** Whether the server answers, asked once the piece had failed. */
  answers: boolean;
  /** When this tab last reloaded itself for a piece, or 0. */
  reloadedAt: number;
  /** When the page last began to leave (`beforeunload`), or 0. */
  leavingAt: number;
  /** When the piece failed. */
  now: number;
}): AfterFailedLoad {
  // A leave given up, a prompt answered "stay", is over within seconds.
  if (input.now - input.leavingAt < 5_000) return "leave";
  if (!input.answers) return "wait";
  return input.now - input.reloadedAt < 30_000 ? "leave" : "reload";
}
