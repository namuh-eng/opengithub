import { execFileSync } from "node:child_process";
import { expect, type Page, test } from "@playwright/test";

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

type SeededSession = {
  cookieName: string;
  cookieValue: string;
  firstRepositoryHref: string;
};

function seedSession(): SeededSession {
  if (!databaseUrl)
    throw new Error("TEST_DATABASE_URL or DATABASE_URL is required");
  return JSON.parse(
    execFileSync(
      "cargo",
      [
        "run",
        "--quiet",
        "-p",
        "opengithub-api",
        "--example",
        "dashboard_e2e_seed",
      ],
      {
        cwd: "..",
        env: {
          ...process.env,
          SESSION_COOKIE_NAME: "og_session",
        },
      },
    ).toString(),
  ) as SeededSession;
}

async function signIn(page: Page, seeded: SeededSession) {
  await page.context().addCookies([
    {
      name: seeded.cookieName,
      value: seeded.cookieValue,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
      secure: false,
    },
  ]);
}

test.skip(
  !databaseUrl,
  "repository file finder E2E needs TEST_DATABASE_URL or DATABASE_URL",
);

test("repo t shortcut opens file finder with local fuzzy filtering and keyboard open", async ({
  page,
}) => {
  const seeded = seedSession();
  await signIn(page, seeded);
  const repositoryHref = seeded.firstRepositoryHref;
  const [, owner, repositoryName] = repositoryHref.split("/");

  await page.goto(repositoryHref);
  await page.keyboard.press("t");
  await expect(page).toHaveURL(
    new RegExp(`/${owner}/${repositoryName}/find/main$`),
  );

  const input = page.getByRole("combobox", { name: "Fuzzy-find a file path" });
  await expect(input).toBeFocused();
  await expect(page.getByRole("listbox")).toBeVisible();
  await expect(page.getByText(/cached paths/)).toBeVisible();
  await expect(page.getByRole("option", { name: /README\.md/ })).toBeVisible();

  await input.fill("read");
  await expect(page.getByRole("option", { name: /README\.md/ })).toBeVisible();
  await expect(page.getByText(/matching paths/)).toBeVisible();

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(
    new RegExp(`/${owner}/${repositoryName}/blob/main/README.md$`),
  );

  await page.goto(`/${owner}/${repositoryName}/find/main`);
  await page
    .getByRole("combobox", { name: "Fuzzy-find a file path" })
    .fill("zzzz-no-file");
  await expect(page.getByRole("status")).toContainText("No matching files");
  await expect(page.locator('a[href="#"], a:not([href])')).toHaveCount(0);
});
