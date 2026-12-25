import { expect, test, type Page } from "@playwright/test";

const pages = [
  { path: "/", h1: /Hi, I.m Francisco/ },
  { path: "/projects/memoria", h1: "MEMORIA" },
  { path: "/projects/edufiable", h1: "Edufiable" },
  { path: "/projects/quests", h1: "Quests@NEI" },
];

for (const { path, h1 } of pages) {
  test(`${path} renders with one h1 and no console errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText(h1);
    expect(errors).toEqual([]);
  });
}

test("theme toggle switches theme and persists after reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const html = page.locator("html");
  await page.getByTestId("theme-toggle").click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.getByTestId("theme-toggle").click();
  await expect(html).toHaveAttribute("data-theme", "light");
});

test("CV download is a PDF", async ({ request }) => {
  const response = await request.get("/cv.pdf");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/pdf");
});

test("every internal link resolves", async ({ page, request }) => {
  const seen = new Set<string>();
  for (const { path } of pages) {
    await page.goto(path);
    const hrefs = await page.locator("a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
    for (const href of hrefs) {
      if (!href.startsWith("/")) continue;
      const target = href.split("#")[0] || "/";
      if (seen.has(target)) continue;
      seen.add(target);
      const res = await request.get(target);
      expect(res.status(), `${href} linked from ${path}`).toBe(200);
    }
  }
  expect(seen.size).toBeGreaterThan(2);
});

test("unknown routes show the 404 page", async ({ page }) => {
  const response = await page.goto("/does-not-exist");
  expect(response?.status()).toBe(404);
  await expect(page.locator("h1")).toHaveText(/doesn.t exist/);
});

test("metadata files are served", async ({ request }) => {
  for (const path of ["/sitemap.xml", "/robots.txt", "/opengraph-image", "/projects/memoria/opengraph-image"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
  }
});

/** Scrolls to a point in the MEMORIA story: 0 is where it pins, 1 is where it lets go. */
async function scrollStory(page: Page, at: number) {
  await page.locator(".memoria-story").evaluate((el, at) => {
    const stage = el.firstElementChild as HTMLElement;
    const start = el.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(stage).top);
    scrollTo({ top: start + (el.clientHeight - stage.offsetHeight) * at, behavior: "instant" });
  }, at);
}

test("the MEMORIA story narrows the photos as you scroll and widens them on the way back", async ({ page }) => {
  await page.goto("/");
  const stage = page.locator(".memoria-stage");
  await scrollStory(page, 0);
  await expect(stage.getByText("All 24 photos")).toBeVisible();
  await scrollStory(page, 0.45);
  await expect(stage.getByText("6 photos", { exact: true })).toBeInViewport();
  await scrollStory(page, 0.95);
  await expect(stage.getByText("2 photos", { exact: true })).toBeInViewport();
  await scrollStory(page, 0.45);
  await expect(stage.getByText("6 photos", { exact: true })).toBeVisible();
});

test("a visitor's own MEMORIA search stays put while scrolling", async ({ page }) => {
  await page.goto("/");
  await scrollStory(page, 1);
  await page.locator("#demo-q").fill("beach in Madeira 2024");
  await page.locator("#demo-q").press("Enter");
  const found = page.locator(".memoria-stage").getByText("2 photos", { exact: true });
  await expect(found).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove Where filter" })).toBeVisible();
  await scrollStory(page, 0.2);
  await expect(page.locator("#demo-q")).toHaveValue("beach in Madeira 2024");
  await expect(found).toBeVisible();
});

test("the import demo starts on the result, replays once in view, and stops", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/Batch completed: 3 created, 1 updated/)).toBeAttached();
  await page.locator("ol[aria-label='Import steps']").scrollIntoViewIfNeeded();
  await expect(page.getByText(/the import is blocked/)).toBeVisible({ timeout: 10000 });
  await expect(page.getByText(/Batch completed: 3 created, 1 updated/)).toBeVisible({ timeout: 25000 });
  await expect(page.getByRole("button", { name: "Play again" })).toBeVisible();
});

test("the check-in demo starts on the result, replays once in view, and stops", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("3 of 3 checked in")).toBeAttached();
  await page.getByText("Git workshop, at the door").scrollIntoViewIfNeeded();
  await expect(page.getByText(/Tiago goes from 4th to 2nd/)).toBeVisible({ timeout: 10000 });
  await expect(page.getByText(/Rui is now in first place/)).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("button", { name: "Scan again" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Leaderboard" }).getByRole("listitem").first()).toHaveText("Rui S., 160 points");
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("demos don't play by themselves", async ({ page }) => {
    await page.goto("/");
    await page.waitForTimeout(2500);
    await expect(page.locator("p", { hasText: /photos? across/ })).toContainText("2 photos");
    // Nothing to scroll through: the story is an ordinary block.
    expect(await page.locator(".memoria-story").evaluate((el) => el.clientHeight - (el.firstElementChild as HTMLElement).offsetHeight)).toBe(0);
    await page.locator("ol[aria-label='Import steps']").scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await expect(page.getByText(/Batch completed/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
    await page.getByText("Git workshop, at the door").scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await expect(page.getByText("3 of 3 checked in")).toBeVisible();
    await expect(page.getByRole("button", { name: "Scan", exact: true })).toBeVisible();
  });
});

test("keyboard focus survives removing a filter", async ({ page }) => {
  await page.goto("/");
  await page.locator("#demo-q").fill("padel with friends last summer");
  await page.locator("#demo-q").press("Enter");
  await page.getByRole("button", { name: "Remove With filter" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(":focus")).toHaveAttribute("aria-label", /Remove \w+ filter/);

});

for (const [path, count] of [["/projects/memoria", 4], ["/projects/edufiable", 3], ["/projects/quests", 3]] as const) {
  test(`${path}: every "On this page" link points at a heading`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(path);
    const links = page.getByRole("navigation", { name: "On this page" }).getByRole("link");
    await expect(links).toHaveCount(count);
    for (const href of await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")))) {
      await expect(page.locator(`h2${href}`), href ?? "").toHaveCount(1);
    }
  });
}

for (const [path, count] of [["/projects/memoria", 4], ["/projects/edufiable", 1]] as const) {
  test(`${path}: diagrams switch layouts without horizontal overflow`, async ({ page }) => {
    for (const width of [412, 360, 640, 1440]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : width === 360 ? 800 : 915 });
      await page.goto(path);
      const panels = page.locator("figure").filter({ has: page.locator("svg[role='img']") });
      await expect(panels).toHaveCount(count);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      for (const panel of await panels.all()) {
        expect(await panel.evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          return bounds.left >= 0 && bounds.right <= innerWidth &&
            [element, ...element.querySelectorAll("*")].every((child) =>
              !(child instanceof HTMLElement) || child.scrollWidth <= child.clientWidth);
        })).toBe(true);
        const phone = panel.locator("[data-diagram-phone]");
        const svg = panel.locator("svg[role='img']");
        if (width < 640) {
          await expect(phone).toBeVisible();
          await expect(svg).toBeHidden();
        } else {
          await expect(phone).toBeHidden();
          await expect(svg).toBeVisible();
        }
      }
    }
  });
}


test("mobile menu dismisses after selection, Escape, and clicking outside", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const menu = page.locator("header details");
  const toggle = menu.locator("summary");
  await toggle.click();
  await menu.getByRole("link", { name: "Projects", exact: true }).click();
  await expect(menu).not.toHaveAttribute("open", "");
  await expect(page).toHaveURL(/#work$/);
  await toggle.click();
  await page.keyboard.press("Escape");
  await expect(menu).not.toHaveAttribute("open", "");
  await expect(toggle).toBeFocused();
  await toggle.click();
  await page.getByRole("heading", { name: "MEMORIA", exact: true }).click({ position: { x: 2, y: 2 } });
  await expect(menu).not.toHaveAttribute("open", "");
});

test("mobile case-study contents navigates and dismisses", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/projects/memoria");
  const contents = page.locator("article header details");
  await contents.locator("summary").click();
  await contents.getByRole("link", { name: "Results", exact: true }).click();
  await expect(contents).not.toHaveAttribute("open", "");
  await expect(page).toHaveURL(/#results$/);
  await expect(page.getByRole("heading", { name: "Results", exact: true })).toBeInViewport();
});

test("narrow home screens keep navigation inside the viewport", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    for (const scrolled of [false, true]) {
      if (scrolled) await page.locator("#work").scrollIntoViewIfNeeded();
      const layout = await page.evaluate(() => ({
        width: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        overflowing: [...document.querySelectorAll("body *")].filter((el) => el.getBoundingClientRect().right > innerWidth).slice(0, 12).map((el) => `${el.tagName}.${el.className}`),
      }));
      expect(layout.scrollWidth, JSON.stringify({ scrolled, ...layout })).toBeLessThanOrEqual(width);
      const navigation = page.getByRole("navigation", { name: "Main", exact: true });
      expect(await navigation.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return bounds.left >= 0 && bounds.right <= innerWidth;
      })).toBe(true);
    }
  }
});

for (const width of [768, 820]) {
  test(`the home page fits a ${width}px tablet`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1024 });
    await page.goto("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test("coming back to the home page through a link starts at its top", async ({ page }) => {
  await page.goto("/projects/memoria");
  await page.getByRole("link", { name: "Francisco Ferreira" }).first().click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: /^Hit the ball/ })).toBeInViewport();
  await page.waitForTimeout(700); // a smooth scroll would have moved by now
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test.describe("hitting the ball before the page is ready", () => {
  // Holds back every script, so React isn't running when the ball is hit.
  async function hitEarly(page: Page, holdFor: number) {
    await page.route(/\/_next\/static\/.*\.js/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, holdFor));
      await route.continue().catch(() => {});
    });
    await page.goto("/", { waitUntil: "commit" });
    await page.locator("a.hero-ball").click({ noWaitAfter: true });
    expect(await page.evaluate(() => window.heroBallReady)).toBeUndefined();
  }

  test("still plays the ball's flight", async ({ page }) => {
    await hitEarly(page, 700);
    await expect(page.locator(".flight-sky")).toBeVisible();
    await expect(page).toHaveURL("/padel?serve=1", { timeout: 20000 });
  });

  test("opens the match anyway when the page takes too long", async ({ page }) => {
    await hitEarly(page, 4000);
    await expect(page).toHaveURL("/padel?serve=1", { timeout: 10000 });
  });
});
