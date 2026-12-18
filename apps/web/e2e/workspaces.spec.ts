import { expect, test } from "./journey";
import { accessibilityViolations, signUpWithTable } from "./setup.ts";

// A workspace made for a first base has no name (ADR 0209): the
// navigation calls it "Workspace" until its owner names it from its page,
// and the navigation follows the new name at once.
test("a workspace without a name is named by its owner", async ({ page }) => {
  await signUpWithTable(page, "Workspace Owner");

  const nav = page.getByRole("navigation", { name: "Bases" });
  await nav.getByRole("link", { name: "Workspace", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Workspace", level: 1 }),
  ).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);

  const saved = page.waitForResponse(
    (response) =>
      response.url().includes("catalog.updateWorkspace") && response.ok(),
  );
  await page.getByLabel("Name of the workspace").fill("Lab notes");
  await page.getByRole("button", { name: "Rename" }).click();
  await saved;
  await expect(
    page.getByRole("heading", { name: "Lab notes", level: 1 }),
  ).toBeVisible();
  await expect(
    nav.getByRole("link", { name: "Workspace Lab notes", exact: true }),
  ).toBeVisible();
  await expect(
    nav.getByRole("link", { name: "Workspace", exact: true }),
  ).toHaveCount(0);
  expect(await accessibilityViolations(page)).toEqual([]);
});
