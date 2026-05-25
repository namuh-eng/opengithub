import type { Page } from "@playwright/test";
import { expect, skipWithoutTestDb, test } from "./_fixtures/auth";

const perfEnabled = process.env.OPENGITHUB_DIFF_PERF_E2E === "1";
const serverBudgetMs = Number(
  process.env.OPENGITHUB_DIFF_PERF_SERVER_BUDGET_MS ?? 800,
);
const ttiBudgetMs = Number(
  process.env.OPENGITHUB_DIFF_PERF_TTI_BUDGET_MS ?? 800,
);

test.skip(
  !perfEnabled || skipWithoutTestDb(),
  "diff perf E2E is opt-in: set OPENGITHUB_DIFF_PERF_E2E=1 with TEST_DATABASE_URL or DATABASE_URL",
);

async function waitForApiHealth(page: Page) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await page.request.get("http://localhost:3016/health", {
        timeout: 1000,
      });
      if (response.ok()) {
        return;
      }
    } catch {
      await page.waitForTimeout(500);
    }
  }
  throw new Error("Rust API did not become healthy for diff perf E2E");
}

async function timedGoto(page: Page, href: string) {
  const started = performance.now();
  const response = await page.goto(href, { waitUntil: "domcontentloaded" });
  const serverMs = performance.now() - started;
  await expect(page.locator("body")).toBeVisible();
  await page.waitForLoadState("networkidle");
  const ttiMs = performance.now() - started;
  return { response, serverMs, ttiMs };
}

test.beforeEach(async ({ page }) => {
  await waitForApiHealth(page);
});

test("commit diff baseline captures server and render timings", async ({
  page,
  seed,
  signIn,
}, testInfo) => {
  const seeded = await seed({ scenes: ["treeRefs"] });
  await signIn(page, seeded, "owner");
  await page.goto(`${seeded.hrefs.treeRepository}/commits/main`);
  const detailHref = await page
    .getByRole("link", { name: /Initial commit/ })
    .first()
    .getAttribute("href");
  expect(detailHref).toBeTruthy();

  await page.context().tracing.start({ screenshots: false, snapshots: true });
  const metrics = await timedGoto(page, detailHref ?? "");
  await page
    .context()
    .tracing.stop({ path: testInfo.outputPath("commit-diff-trace.zip") });

  expect(metrics.response?.ok()).toBe(true);
  expect(metrics.serverMs).toBeLessThanOrEqual(serverBudgetMs);
  expect(metrics.ttiMs).toBeLessThanOrEqual(ttiBudgetMs);
  await expect(page.locator("article.card[id^='diff-']").first()).toBeVisible();
  testInfo.attach("commit-diff-metrics", {
    body: JSON.stringify(metrics, null, 2),
    contentType: "application/json",
  });
});
