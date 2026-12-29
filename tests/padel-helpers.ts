import type { Page } from "@playwright/test";

/** The losing shot sits in a different place each time, so winners are picked by name. */
const WINNERS: Record<string, string> = { tools: "volley", research: "bajada", kitswipe: "vibora", matchPoint: "smash", tiebreak: "smash" };

export async function chooseWinner(page: Page) {
  const decision = await page.locator(".padel-match").getAttribute("data-pending-choice");
  await page.locator(`dialog[open] [data-shot="${WINNERS[decision ?? ""] ?? "volley"}"]`).click();
}
