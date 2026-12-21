/**
 * Runs `run` once for a burst of calls: `delay` after the first of them,
 * whatever came meanwhile, and again for the calls that come after it
 * ran. A page that reads again what others changed reads once per burst,
 * not once per change. When `run` gives a promise (a read), calls made
 * while it is under way wait for it: one more run follows, never two side
 * by side, and the last change is still read.
 */
export function oncePerBurst(
  run: () => unknown,
  delay: number,
): { soon: () => void; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let again = false;
  const fire = () => {
    timer = undefined;
    const done = run();
    if (!(done instanceof Promise)) return;
    running = true;
    const settled = () => {
      running = false;
      if (again) {
        again = false;
        soon();
      }
    };
    done.then(settled, settled);
  };
  const soon = () => {
    if (running) {
      again = true;
      return;
    }
    timer ??= setTimeout(fire, delay);
  };
  return {
    soon,
    cancel() {
      clearTimeout(timer);
      timer = undefined;
      again = false;
    },
  };
}
