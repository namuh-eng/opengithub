import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const script = resolve(process.cwd(), "scripts/validate-production-env.mjs");
const dockerfile = resolve(process.cwd(), "../Dockerfile.web");

const cleanEnv: Record<string, string | undefined> = {
  PATH: process.env.PATH ?? "/usr/bin:/bin:/usr/local/bin",
  HOME: process.env.HOME,
  NODE_ENV: "test",
};

function run(env: Record<string, string | undefined>) {
  const result = spawnSync(process.execPath, [script], {
    env: { ...cleanEnv, ...env } as NodeJS.ProcessEnv,
    encoding: "utf8",
  });
  return { ...result, combined: `${result.stdout}\n${result.stderr}` };
}

describe("production runtime env validation", () => {
  it("allows local development defaults without deployed runtime markers", () => {
    const result = run({});

    expect(result.status, result.combined).toBe(0);
  });

  it("fails fast with clear errors for missing deployed web env", () => {
    const result = run({ APP_ENV: "production" });

    expect(result.status, result.combined).toBe(1);
    expect(result.combined).toContain(
      "Production web runtime configuration is invalid",
    );
    expect(result.combined).toContain("APP_URL is required");
    expect(result.combined).toContain("PUBLIC_APP_URL is required");
    expect(result.combined).toContain("NEXT_PUBLIC_APP_URL is required");
    expect(result.combined).toContain("API_URL is required");
    expect(result.combined).toContain("NEXT_PUBLIC_API_URL is required");
    expect(result.combined).toContain("SESSION_SECRET is required");
    expect(result.combined).toContain(
      "SESSION_COOKIE_SECURE must be true in staging/production",
    );
  });

  it("requires https URLs and secure cookies in staging", () => {
    const result = run({
      APP_ENV: "staging",
      APP_URL: "http://app.example.com",
      PUBLIC_APP_URL: "https://app.example.com",
      NEXT_PUBLIC_APP_URL: "https://app.example.com",
      API_URL: "https://api.example.com",
      NEXT_PUBLIC_API_URL: "https://api.example.com",
      SESSION_SECRET: "secret",
      AUTH_GOOGLE_ID: "google-id",
      AUTH_GOOGLE_SECRET: "google-secret",
      SESSION_COOKIE_SECURE: "false",
    });

    expect(result.status, result.combined).toBe(1);
    expect(result.combined).toContain(
      "APP_URL must use https in staging/production",
    );
    expect(result.combined).toContain(
      "SESSION_COOKIE_SECURE must be true in staging/production",
    );
  });

  it("accepts the documented deployed web env contract", () => {
    const result = run({
      APP_ENV: "production",
      APP_URL: "https://app.example.com",
      PUBLIC_APP_URL: "https://app.example.com",
      NEXT_PUBLIC_APP_URL: "https://app.example.com",
      API_URL: "https://api.example.com",
      NEXT_PUBLIC_API_URL: "https://api.example.com",
      SESSION_SECRET: "secret",
      AUTH_GOOGLE_ID: "google-id",
      AUTH_GOOGLE_SECRET: "google-secret",
      SESSION_COOKIE_SECURE: "true",
    });

    expect(result.status, result.combined).toBe(0);
  });

  it("runs validation before the standalone web server in the production image", () => {
    const contents = readFileSync(dockerfile, "utf8");

    expect(contents).toContain(
      "COPY --from=builder --chown=nextjs:nodejs /app/web/scripts ./scripts",
    );
    expect(contents).toContain(
      'CMD ["sh", "-c", "node scripts/validate-production-env.mjs && node server.js"]',
    );
  });
});
