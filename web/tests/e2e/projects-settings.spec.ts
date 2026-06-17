import { execFileSync } from "node:child_process";
import { expect, type Page, test } from "@playwright/test";

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

type SeededNavigation = {
  cookieName: string;
  cookieValue: string;
  projectsWorkspaceHref: string;
};

function seedNavigation(): SeededNavigation {
  if (!databaseUrl) {
    throw new Error("TEST_DATABASE_URL or DATABASE_URL is required");
  }

  const output = execFileSync(
    "./hack/cargo_locked.sh",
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
        DASHBOARD_E2E_EMPTY: "0",
        PROJECTS_WORKSPACE_E2E: "1",
        SESSION_COOKIE_NAME: "og_session",
      },
    },
  ).toString();
  return JSON.parse(output) as SeededNavigation;
}

async function signIn(page: Page, seeded: SeededNavigation) {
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

function projectPath(seeded: SeededNavigation, suffix: string) {
  return seeded.projectsWorkspaceHref.replace(/\/views\/\d+.*/, suffix);
}

async function expectNoDeadControls(page: Page) {
  await expect(page.locator('a[href="#"], a:not([href])')).toHaveCount(0);
  for (const button of await page.locator("button:visible").all()) {
    await expect(button).toHaveAccessibleName(/.+/);
  }
}

async function expectNoHorizontalOverflow(page: Page) {
  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(horizontalOverflow).toBe(false);
}

test.skip(
  !databaseUrl,
  "Projects settings E2E needs TEST_DATABASE_URL or DATABASE_URL",
);

test("Projects settings support signed-in metadata, access, templates, and danger-zone administration", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const seeded = seedNavigation();
  await signIn(page, seeded);

  await page.goto(projectPath(seeded, "/settings"), {
    waitUntil: "domcontentloaded",
  });
  await expect(
    page.getByRole("heading", { name: "Project metadata" }),
  ).toBeVisible();
  await expect(page.getByLabel("README Markdown")).toBeVisible();
  await expect(page.getByLabel("Visibility")).toBeVisible();
  await expect(page.getByLabel("Default repository")).toBeVisible();
  await expect(page.getByRole("link", { name: "Templates" })).toHaveAttribute(
    "href",
    /\/settings\/templates$/,
  );

  const renamedTitle = `QA settings ${Date.now()}`;
  await page.getByLabel("Title", { exact: true }).fill(renamedTitle);
  await page
    .getByLabel("Short description")
    .fill("Verified by projects-007 QA.");
  await page
    .getByLabel("README Markdown")
    .fill("## QA settings\nBrowser verified.");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Project settings saved.")).toBeVisible();
  await expect(page.getByRole("heading", { name: renamedTitle })).toBeVisible();

  await page.getByLabel("State").selectOption("complete");
  await page.getByLabel("Start date").fill("2026-05-01");
  await page.getByLabel("Target date").fill("2026-05-31");
  await page
    .getByLabel("Message")
    .fill("Settings QA browser gate is complete.");
  await page.getByRole("button", { name: "Publish update" }).click();
  await expect(
    page.getByText("Project status update published."),
  ).toBeVisible();
  await expect(
    page.getByText("Settings QA browser gate is complete.").last(),
  ).toBeVisible();
  await expectNoDeadControls(page);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    fullPage: true,
    path: "../ralph/screenshots/build/projects-007-settings-general.jpg",
  });

  await page.getByRole("link", { name: "Access" }).click();
  await expect(page.getByText("Add collaborators or teams")).toBeVisible();
  await expect(page.getByLabel("Collaborator or team")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add access" })).toBeVisible();
  await expectNoDeadControls(page);

  await page.goto(projectPath(seeded, "/settings/templates"), {
    waitUntil: "domcontentloaded",
  });
  await expect(page.getByText("Reusable project template")).toBeVisible();
  const templateTitle = `Template ${Date.now()}`;
  const templateCheckbox = page.getByLabel("Set this project as a template");
  if (!(await templateCheckbox.isChecked())) {
    await templateCheckbox.check();
  }
  await page.getByLabel("Template title").fill(templateTitle);
  await page
    .getByLabel("Copy-source information")
    .fill("Copy-source verified by projects-007 QA.");
  await page.getByRole("button", { name: "Save template" }).click();
  await expect(page.getByText("Template settings saved.")).toBeVisible();
  await expect(
    page.getByText(/Copies start from this project's current fields/),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    fullPage: true,
    path: "../ralph/screenshots/build/projects-007-settings-templates.jpg",
  });

  await page.goto(projectPath(seeded, "/settings/danger"), {
    waitUntil: "domcontentloaded",
  });
  await expect(page.getByText("Project lifecycle")).toBeVisible();
  const reopenBeforeClose = page.getByRole("button", {
    name: "Reopen project",
  });
  if (await reopenBeforeClose.isVisible()) {
    await reopenBeforeClose.click();
    await expect(page.getByText("Project reopened.")).toBeVisible();
  }
  await page.getByRole("button", { name: "Close project" }).click();
  await expect(page.getByText("Project closed.")).toBeVisible();
  await page.getByRole("button", { name: "Reopen project" }).click();
  await expect(page.getByText("Project reopened.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Delete project" }),
  ).toBeDisabled();
  await page.getByLabel(new RegExp(`Type ${renamedTitle}`)).fill(renamedTitle);
  await expect(
    page.getByRole("button", { name: "Delete project" }),
  ).toBeEnabled();
  await expectNoDeadControls(page);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    fullPage: true,
    path: "../ralph/screenshots/build/projects-007-settings-danger.jpg",
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByText("Project lifecycle")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
