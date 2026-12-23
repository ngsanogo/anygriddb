import { Dialog, DialogContent, Kbd } from "@tableurdb/ui";
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { asksForHelp } from "./help-key";
import { useShortcutList } from "./shortcut-list";

/** Opens the shortcut help from anywhere, e.g. a menu item. */
export function openShortcuts(): void {
  window.dispatchEvent(new Event("tdb:shortcuts"));
}

function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
  );
}

/** Keyboard help, opened from anywhere by its key (`asksForHelp`). */
export function ShortcutsDialog() {
  const { t } = useLingui();
  const groups = useShortcutList();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (asksForHelp(event, typing(event.target))) {
        event.preventDefault();
        setOpen(true);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("tdb:shortcuts", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("tdb:shortcuts", onOpen);
    };
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title={t`Keyboard shortcuts`} wide>
        {/* One group under the other, whole: a short one leaves no gap. */}
        <div className="gap-5 sm:columns-2">
          {groups.map(({ title, items }) => (
            <section key={title} className="mb-5 break-inside-avoid">
              <h3 className="mb-2 text-xs font-medium text-muted-foreground">
                {title}
              </h3>
              <ul className="flex flex-col gap-1.5 text-sm">
                {items.map(({ keys, label }) => (
                  <li
                    key={label}
                    className="flex items-start justify-between gap-3"
                  >
                    <span>{label}</span>
                    <span className="flex shrink-0 gap-1">
                      {keys.map((key) => (
                        <Kbd key={key}>{key}</Kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
