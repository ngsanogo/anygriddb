import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, sources } from "./source-files.test-helpers";

// A toast tells what the reader cannot see from where they look: what can
// be undone, what ends out of sight (a job, a mail, the clipboard), what
// changes something elsewhere. A setting saved is said beside the setting
// (`SavedHere`, `components/shell/save-state.tsx`), and a change the page
// shows needs no word. A toast that says only "Saved" or "Done" says
// neither, so the sources are read for it.

const FOLDERS = ["apps/web/app", "apps/web/components", "apps/web/lib"];

/** The messages a source's success toasts give that tell nothing. */
function emptyToasts(source: string): string[] {
  const said = [...source.matchAll(/toast\.success\(\s*([^;]*?)\)\s*;/g)];
  return said.flatMap((call) =>
    [...(call[1] ?? "").matchAll(/t`([^`]*)`/g)]
      .map((message) => message[1] ?? "")
      .filter((message) => /^(saved|done|settings saved)$/i.test(message)),
  );
}

describe("emptyToasts", () => {
  it("finds a toast that says only that something was saved or done", () => {
    expect(emptyToasts("toast.success(t`Saved`);")).toEqual(["Saved"]);
    expect(
      emptyToasts("toast.success(\n  busy ? t`Done` : t`Settings saved`,\n);"),
    ).toEqual(["Done", "Settings saved"]);
  });

  it("lets a toast say what happened out of sight", () => {
    expect(
      emptyToasts("toast.success(t`Test email sent to ${{ to: sent.to }}`);"),
    ).toEqual([]);
    expect(emptyToasts("toast.success(t`The automation ran`);")).toEqual([]);
  });
});

describe("the app's success toasts", () => {
  it("each say what the reader could not see", () => {
    const empty = FOLDERS.flatMap((folder) =>
      sources(join(ROOT, folder)).flatMap((path) =>
        emptyToasts(readFileSync(path, "utf8")).map(
          (message) => `${relative(ROOT, path)}: ${message}`,
        ),
      ),
    );
    expect(empty).toEqual([]);
  });
});
