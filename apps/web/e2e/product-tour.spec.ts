import { expect, type Locator, type Page, test } from "./journey";
import {
  accessibilityViolations,
  signUpWithTable,
  watchPolicy,
} from "./setup.ts";

/** The ring is round what the step shows, and the card shows all it says. */
async function expectWholeCard(page: Page, tour: Locator, anchor: string) {
  const corner = async (selector: string) => {
    const box = await page.locator(selector).boundingBox();
    return box && [Math.round(box.x), Math.round(box.y)];
  };
  // The ring goes to a new step's anchor a moment after its words change.
  await expect
    .poll(async () => {
      const [x = 0, y = 0] = (await corner("[data-tour-ring]")) ?? [];
      return [x + 4, y + 4];
    })
    .toEqual(await corner(`[data-tour-anchor="${anchor}"]`));
  // The popover around the dialog is what too little room cuts.
  await expect
    .poll(() =>
      tour.evaluate(({ parentElement: card }) =>
        card ? card.scrollHeight - card.clientHeight : null,
      ),
    )
    .toBe(0);
}

test("a first grid with rows walks the product tour once", async ({ page }) => {
  const blocked = watchPolicy(page);
  await signUpWithTable(page, "Tour User", { productTour: true });

  const tour = page.getByRole("dialog", { name: "Product tour" });
  await expect(tour).toHaveCount(0);

  await page.getByRole("button", { name: "Add a row", exact: true }).click();
  await expect(tour).toBeVisible();
  await expect(tour).toContainText("Your bases");
  await expect(tour).toContainText("1 of 5");
  expect(await accessibilityViolations(page)).toEqual([]);
  await expectWholeCard(page, tour, "sidebar");

  for (const [step, anchor, title] of [
    [2, "views", "Views"],
    [3, "filter", "Filter and search"],
    [4, "rows", "Open a row"],
    [5, "command", "Jump anywhere"],
  ] as const) {
    await tour.getByRole("button", { name: "Next" }).click();
    await expect(tour).toContainText(title);
    await expect(tour).toContainText(`${step} of 5`);
    await expectWholeCard(page, tour, anchor);
  }
  await tour.getByRole("button", { name: "Finish" }).click();
  await expect(tour).toHaveCount(0);

  // The grid tips may show after the tour; the tour itself does not return.
  await page.reload();
  await page.getByRole("grid").waitFor();
  await expect(tour).toHaveCount(0);
  expect(blocked).toEqual([]);
});

test("skip ends the product tour for this browser", async ({ page }) => {
  await signUpWithTable(page, "Skip Tour", { productTour: true });
  await page.getByRole("button", { name: "Add a row", exact: true }).click();
  const tour = page.getByRole("dialog", { name: "Product tour" });
  await expect(tour).toBeVisible();
  await tour.getByRole("button", { name: "Skip" }).click();
  await expect(tour).toHaveCount(0);
  await page.reload();
  await page.getByRole("grid").waitFor();
  await expect(tour).toHaveCount(0);
});

test("Escape ends the product tour for this browser", async ({ page }) => {
  await signUpWithTable(page, "Escape Tour", { productTour: true });
  await page.getByRole("button", { name: "Add a row", exact: true }).click();
  const tour = page.getByRole("dialog", { name: "Product tour" });
  await expect(tour).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour).toHaveCount(0);
  await page.reload();
  await page.getByRole("grid").waitFor();
  await expect(tour).toHaveCount(0);
});
