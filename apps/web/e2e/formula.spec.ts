import { expect, test } from "./journey";
import {
  accessibilityViolations,
  pickFieldType,
  signUpWithTable,
  watchPolicy,
} from "./setup.ts";

// The formula editor (ADR 0021): completion of fields and functions,
// an error placed where the formula fails, and the computed column.
test("a formula field written with completion computes in the grid", async ({
  page,
}) => {
  const blocked = watchPolicy(page);
  await signUpWithTable(page, "Formula User");

  await page.getByRole("button", { name: "Add a row", exact: true }).click();
  await page.locator('[role="gridcell"][data-column="name"]').first().click();
  const saved = page.waitForResponse(
    (response) => response.url().includes("rows.updateMany") && response.ok(),
  );
  await page.keyboard.type("abcd");
  await page.keyboard.press("Enter");
  await saved;

  await page.getByRole("button", { name: "Add a field" }).click();
  const dialog = page.getByRole("dialog");
  const create = dialog.getByRole("button", { name: "Create field" });
  // A field without a name is not sent: the dialog says so under it, and
  // the keyboard goes there.
  await create.click();
  await expect(dialog.getByText("Name the field.")).toBeVisible();
  await expect(dialog.getByLabel("Field name")).toBeFocused();
  await dialog.getByLabel("Field name").fill("Longueur");
  await expect(dialog.getByText("Name the field.")).toBeHidden();
  await pickFieldType(page, dialog, "Formula");
  const editor = dialog.getByRole("textbox", { name: "Formula" });
  // CodeMirror loads with the first formula.
  await expect(editor).toBeVisible();
  // An empty formula is not sent either.
  const status = dialog.getByRole("status");
  await create.click();
  await expect(status).toHaveText("Write the formula.");
  await expect(editor).toBeFocused();

  // The palette says what a function does, found by what it does, and
  // writes it with the cursor between its parentheses.
  const help = dialog.getByTestId("formula-fn-help");
  await dialog.getByLabel("Search functions").fill("characters");
  const len = dialog.getByRole("button", { name: "LEN", exact: true });
  await len.hover();
  await expect(help).toContainText("LEN(text)");
  await expect(help).toContainText("The number of characters.");
  await expect(help).toContainText("LEN({Name})");
  await len.click();
  await expect(editor).toHaveText("LEN()");
  await page.keyboard.type("1");
  await expect(editor).toHaveText("LEN(1)");
  await dialog.getByLabel("Search functions").fill("");
  // Every function is a button, and each is a target a finger finds:
  // sixteen pixels tall, in rows four pixels apart, they were not.
  await expect(
    dialog.getByRole("button", { name: "IF", exact: true }),
  ).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);

  // An unknown function is named under the editor, underlined, and not
  // sent.
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("LENN(");
  await expect(status).toHaveText(/LENN/);
  await expect(dialog.locator(".cm-lintRange-error")).toHaveCount(1);
  await create.click();
  await expect(editor).toBeFocused();
  await expect(status).toHaveText(/LENN/);

  // Start again with completion: a function, then a field.
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("le");
  await dialog.getByRole("option", { name: /^LEN/ }).click();
  await page.keyboard.type("{N");
  await dialog.getByRole("option", { name: "{Name}" }).click();
  await expect(editor).toHaveText("LEN({Name})");
  await expect(status).toHaveText("");

  await create.click();
  await expect(dialog).toBeHidden();
  await expect(
    page.locator('[role="gridcell"][aria-label^="Longueur:"]').first(),
  ).toHaveAttribute("aria-label", "Longueur: 4");
  expect(blocked).toEqual([]);
});
