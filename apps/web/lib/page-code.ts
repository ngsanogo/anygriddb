import { createElement, use, type ComponentType, type ReactNode } from "react";

/** What loads its own code, and says when it has. */
export type OwnCode = { preload: () => Promise<void> };

/**
 * A page that loads its own code: a share link or the sign-in page does
 * not download the grid. The router loads it with its route, before the
 * page is drawn (`preload`, which it calls and waits for): the page
 * before stays meanwhile, and the router's wait shows only once the code
 * is long to come. A page drawn while its code loads shows a wait, and
 * what follows a wait is held back until 300 ms after it appeared,
 * however soon the code came: every first visit of a page paid them.
 */
export function page<P extends object>(
  load: () => Promise<ComponentType<P>>,
): ((props: P) => ReactNode) & OwnCode {
  const code: {
    loading?: Promise<ComponentType<P>>;
    Loaded?: ComponentType<P>;
  } = {};
  const loading = () => {
    code.loading ??= load().then(
      (Loaded) => {
        code.Loaded = Loaded;
        return Loaded;
      },
      (error: unknown) => {
        // The next visit asks for it again.
        code.loading = undefined;
        throw error;
      },
    );
    return code.loading;
  };
  function Page(props: P) {
    // Drawn before its route loaded it, it waits as a lazy component does.
    const Loaded = code.Loaded ?? use(loading());
    return createElement(Loaded, props);
  }
  return Object.assign(Page, {
    preload: async () => {
      await loading();
    },
  });
}

/**
 * A route's component that draws pages loading their own code: it names
 * them, and the router loads them with the route.
 */
export function drawing<T extends ComponentType>(
  pages: readonly OwnCode[],
  component: T,
): T & OwnCode {
  return Object.assign(component, {
    preload: async () => {
      await Promise.all(pages.map((one) => one.preload()));
    },
  });
}
