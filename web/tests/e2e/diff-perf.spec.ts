import type { Locator, Page } from "@playwright/test";
import {
  expect,
  expectNoDeadControls,
  expectNoHorizontalOverflow,
  skipWithoutTestDb,
  test,
} from "./_fixtures/auth";

declare global {
  interface Window {
    __diffPerfLongTasks?: Array<{
      duration: number;
      name: string;
      start: number;
    }>;
  }
}

type WikiMutationResult = {
  page: {
    slug: string;
    href: string;
    revision?: { id: string; shortOid?: string };
  };
  redirectHref: string;
};

type DiffPerfMetric = {
  surface: "pull_request_files" | "commit_detail" | "wiki_compare";
  href: string;
  readyMs: number;
  navDurationMs: number | null;
  firstContentfulPaintMs: number | null;
  longTaskCount: number;
  maxLongTaskMs: number;
};

const assertPerfBudgets = process.env.OPENGITHUB_DIFF_PERF_ASSERTIONS === "1";
const metrics: DiffPerfMetric[] = [];

test.skip(
  skipWithoutTestDb(),
  "diff perf E2E needs TEST_DATABASE_URL or DATABASE_URL",
);
test.describe.configure({ timeout: 180_000 });

test.beforeEach(async ({ page }) => {
  await installLongTaskObserver(page);
  await waitForApiHealth(page);
});

// biome-ignore lint/correctness/noEmptyPattern: Playwright requires destructuring on the first arg
test.afterEach(async ({}, testInfo) => {
  await testInfo.attach("diff-perf-metrics.json", {
    body: JSON.stringify(metrics, null, 2),
    contentType: "application/json",
  });
  metrics.length = 0;
});

test("captures gated diff performance baselines across PR, commit, and wiki surfaces", async ({
  page,
  seed,
  signIn,
}, testInfo) => {
  const seeded = await seed({ scenes: ["treeRefs", "pullRequestMerge"] });
  await signIn(page, seeded, "owner");

  expect(seeded.hrefs.pullRequestMerge).toBeTruthy();
  expect(seeded.hrefs.treeRepository).toBeTruthy();
  expect(seeded.hrefs.repositoryWiki).toBeTruthy();

  await throttleCpuIfChromium(page);

  const pullRequestFilesHref = `${seeded.hrefs.pullRequestMerge}/files`;
  metrics.push(
    await measureReady(page, {
      surface: "pull_request_files",
      href: pullRequestFilesHref,
      ready: page.getByRole("heading", { name: /Files changed/ }),
    }),
  );
  await expectNoDeadControls(page);
  await expectNoHorizontalOverflow(page);

  const commitDetailHref = await latestCommitDetailHref(
    page,
    seeded.hrefs.treeRepository,
  );
  metrics.push(
    await measureReady(page, {
      surface: "commit_detail",
      href: commitDetailHref,
      ready: page.getByRole("heading", { name: "Changed files" }),
    }),
  );
  await expect(page.locator("article.card[id^='diff-']").first()).toBeVisible();
  await expectNoDeadControls(page);
  await expectNoHorizontalOverflow(page);

  const wikiCompareHref = await createTwoRevisionWikiCompareHref(
    page,
    seeded.cookieName,
    seeded.cookies.owner,
    seeded.hrefs.repositoryWiki,
  );
  metrics.push(
    await measureReady(page, {
      surface: "wiki_compare",
      href: wikiCompareHref,
      ready: page.getByRole("heading", { name: "Compare revisions" }),
    }),
  );
  await expect(page.getByText("Original diff perf body.")).toBeVisible();
  await expect(page.getByText("Updated diff perf body.")).toBeVisible();
  await expectNoDeadControls(page);
  await expectNoHorizontalOverflow(page);

  await testInfo.attach("diff-perf-summary.json", {
    body: JSON.stringify({ assertPerfBudgets, metrics }, null, 2),
    contentType: "application/json",
  });

  if (assertPerfBudgets) {
    for (const metric of metrics) {
      expect(
        metric.readyMs,
        `${metric.surface} ready time`,
      ).toBeLessThanOrEqual(metric.surface === "commit_detail" ? 1000 : 800);
      expect(
        metric.longTaskCount,
        `${metric.surface} long tasks > 50ms`,
      ).toBeLessThanOrEqual(3);
    }
  }
});

async function waitForApiHealth(page: Page) {
  for (let attempt = 0; attempt < 180; attempt += 1) {
    try {
      const response = await page.request.get("http://localhost:3016/health", {
        timeout: 1000,
      });
      if (response.ok()) {
        return;
      }
    } catch {
      // make dev starts Next and Rust together; Next can win the readiness race.
    }
    await page.waitForTimeout(500);
  }
  throw new Error("Rust API did not become healthy for diff perf E2E");
}

async function installLongTaskObserver(page: Page) {
  await page.addInitScript(() => {
    window.__diffPerfLongTasks = [];
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__diffPerfLongTasks?.push({
            duration: entry.duration,
            name: entry.name,
            start: entry.startTime,
          });
        }
      });
      observer.observe({ entryTypes: ["longtask"] });
    } catch {
      // Long Task API is Chromium-only; absence should not hide page regressions.
    }
  });
}

async function throttleCpuIfChromium(page: Page) {
  try {
    const client = await page.context().newCDPSession(page);
    await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  } catch {
    // Non-Chromium projects still capture ready-time metrics without CDP throttling.
  }
}

async function measureReady(
  page: Page,
  options: {
    surface: DiffPerfMetric["surface"];
    href: string;
    ready: Locator;
  },
): Promise<DiffPerfMetric> {
  const startedAt = performance.now();
  await page.goto(options.href, { waitUntil: "domcontentloaded" });
  await expect(options.ready).toBeVisible();
  await page.evaluate(() => new Promise(requestAnimationFrame));
  const readyMs = performance.now() - startedAt;
  const browserMetrics = await page.evaluate(() => {
    const navigation = performance.getEntriesByType("navigation")[0];
    const paint = performance
      .getEntriesByType("paint")
      .find((entry) => entry.name === "first-contentful-paint");
    const longTasks = window.__diffPerfLongTasks ?? [];
    return {
      navDurationMs: navigation?.duration ?? null,
      firstContentfulPaintMs: paint?.startTime ?? null,
      longTaskCount: longTasks.filter((task) => task.duration > 50).length,
      maxLongTaskMs: longTasks.reduce(
        (max, task) => Math.max(max, task.duration),
        0,
      ),
    };
  });
  return {
    surface: options.surface,
    href: options.href,
    readyMs: Math.round(readyMs),
    navDurationMs:
      browserMetrics.navDurationMs === null
        ? null
        : Math.round(browserMetrics.navDurationMs),
    firstContentfulPaintMs:
      browserMetrics.firstContentfulPaintMs === null
        ? null
        : Math.round(browserMetrics.firstContentfulPaintMs),
    longTaskCount: browserMetrics.longTaskCount,
    maxLongTaskMs: Math.round(browserMetrics.maxLongTaskMs),
  };
}

async function latestCommitDetailHref(page: Page, repositoryHref: string) {
  await page.goto(`${repositoryHref}/commits/main`);
  const commitLink = page.getByRole("link", { name: /Initial commit/ }).first();
  await expect(commitLink).toBeVisible();
  const href = await commitLink.getAttribute("href");
  expect(href).toMatch(new RegExp(`${repositoryHref}/commit/`));
  return href as string;
}

function repositoryParts(repositoryWikiHref: string) {
  const [, owner, repo] = repositoryWikiHref.split("/");
  return { owner, repo };
}

async function createTwoRevisionWikiCompareHref(
  page: Page,
  cookieName: string,
  cookieValue: string,
  repositoryWikiHref: string,
) {
  const { owner, repo } = repositoryParts(repositoryWikiHref);
  const cookie = `${cookieName}=${cookieValue}`;
  const unique = Date.now().toString(36);
  const title = `Diff Perf ${unique}`;
  const createResponse = await page.request.post(
    `http://localhost:3016/api/repos/${owner}/${repo}/wiki/pages`,
    {
      headers: { cookie },
      data: {
        title,
        markdown: `# ${title}\n\nOriginal diff perf body.`,
        message: `Create ${title}`,
        editMode: "markdown",
      },
    },
  );
  expect(createResponse.status()).toBe(201);
  const created = (await createResponse.json()) as WikiMutationResult;
  const baseRevisionId = created.page.revision?.id;
  expect(baseRevisionId).toBeTruthy();

  const updateResponse = await page.request.patch(
    `http://localhost:3016/api/repos/${owner}/${repo}/wiki/${encodeURIComponent(
      created.page.slug,
    )}`,
    {
      headers: { cookie },
      data: {
        title,
        markdown: `# ${title}\n\nUpdated diff perf body.`,
        message: `Update ${title}`,
        editMode: "markdown",
        expectedRevisionId: baseRevisionId,
      },
    },
  );
  expect(updateResponse.status()).toBe(200);
  const updated = (await updateResponse.json()) as WikiMutationResult;
  const headRevisionId = updated.page.revision?.id;
  expect(headRevisionId).toBeTruthy();

  return `${repositoryWikiHref}/_compare?base=${baseRevisionId}&head=${headRevisionId}&page=${encodeURIComponent(
    created.page.slug,
  )}`;
}
