import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { activateLocale, initialLocale } from "../lib/i18n";
import { startFirstPage } from "../lib/first-page";
import { firstSessionRead, tableNamed } from "../lib/first-reads";
import { afterFailedLoad, showLoadFailure } from "../lib/load-failure";
import { watchPressAfterDrag } from "../lib/press-after-drag";
import { reportFailure, reportUncaught } from "../lib/report-failure";
import { queryClient, reads, trpc } from "../lib/trpc";
import { hasUnsentChanges } from "../lib/unsent-changes";
import { Providers } from "./providers";
import { appRoute, router } from "./router";
import "./globals.css";

// The press that follows a drag and drop reaches every control.
watchPressAfterDrag(window);

// A piece of the app that fails to load: a tab opened before an update is
// reloaded once to get the new page, and a tab with no network waits for it
// (`afterFailedLoad`).
let waitingForNetwork = false;
let leavingAt = 0;
window.addEventListener("beforeunload", (event) => {
  // A change the page would lose asks first, and the page may stay.
  if (hasUnsentChanges()) {
    event.preventDefault();
    return;
  }
  leavingAt = Date.now();
});
window.addEventListener("vite:preloadError", (event) => {
  const key = "tableurdb_reloaded_for_update";
  let reloadedAt: number;
  try {
    reloadedAt = Number(window.sessionStorage.getItem(key) ?? 0);
  } catch {
    return;
  }
  const next = afterFailedLoad({
    online: window.navigator.onLine,
    reloadedAt,
    leavingAt,
    now: Date.now(),
  });
  if (next === "leave") return;
  if (next === "wait") {
    // The failure is left to the app's own fallback, which says it.
    if (waitingForNetwork) return;
    waitingForNetwork = true;
    window.addEventListener(
      "online",
      () => {
        window.location.reload();
      },
      { once: true },
    );
    return;
  }
  try {
    window.sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

const root = document.getElementById("root");
if (!root) throw new Error("The page has no root element");

reportUncaught();

// The first render already speaks the person's language: its words are
// asked for first, and what the page needs after them beside them.
const words = activateLocale(initialLocale());
const [firstRoutes, firstParams] = router.getMatchedRoutes(
  window.location.pathname,
);
startFirstPage({
  routes: firstRoutes,
  sessionRoute: appRoute,
  code: (route) => router.loadRouteChunk(route),
  instance: () => queryClient.query(reads.auth.instance.queryOptions()),
  session: () =>
    queryClient.query(
      firstSessionRead({
        api: reads,
        cache: queryClient,
        ask: (input) => trpc.firstPage.read.query(input),
        again: () => trpc.session.current.query(),
        tableId: tableNamed(firstParams),
      }),
    ),
  // The reads leave together with the page's next task.
  onceSent: (run) => setTimeout(run, 0),
});

// Without its words there is nothing to draw: say so, rather than leave
// a blank page.
try {
  await words;
} catch (error) {
  showLoadFailure(root, initialLocale());
  reportFailure("error", error);
  throw error;
}

createRoot(root).render(
  <StrictMode>
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  </StrictMode>,
);
