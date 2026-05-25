# Diff View Performance Baseline

Date: 2026-05-25
Owner lane: worker-3 verification/baseline
Plan: `.omc/plans/diff-view-performance.md`

## Safety net added

- `web/tests/e2e/diff-perf.spec.ts` covers three real DB-backed diff surfaces:
  - PR Files Changed (`pullRequestMerge` scene)
  - Commit Detail (`treeRefs` scene)
  - Wiki Compare (creates two real wiki revisions through the Rust API)
- The spec verifies page readiness, accessibility-safe controls, no horizontal overflow, and at least one rendered diff card/line on the commit surface.
- Performance budget assertions are gated behind `OPENGITHUB_DIFF_PERF_ASSERTIONS=1` so normal CI can collect baseline metrics without flaky hard failures.
- Metrics are attached as `diff-perf-metrics.json` / `diff-perf-summary.json` and include ready time, navigation duration, first contentful paint when available, long task count, and max long task duration.
- Chromium runs attempt 4x CPU throttling through CDP; non-Chromium runs still collect readiness metrics.

## Baseline capture protocol

```sh
make doctor
npm --prefix web run test:e2e -- diff-perf.spec.ts
OPENGITHUB_DIFF_PERF_ASSERTIONS=1 npm --prefix web run test:e2e -- diff-perf.spec.ts
```

The first command verifies the local test stack. The second command captures non-gating metrics. The third command enables the Phase 0 perf budget gate when the test machine is intentionally prepared for perf runs.

## Current worker-3 capture attempt

Environment setup:

- `npm --prefix web ci` restored web dependencies.
- `make SETUP_DONE=.ralph-setup-done setup-local` started `opengithub-postgres-test` and ended with `Local verification stack is healthy`; sqlx reported a pre-existing migration-history warning (`migration 202605170001 was previously applied but is missing in the resolved migrations`) before doctor passed.
- Final `timeout 120s make SETUP_DONE=.ralph-setup-done doctor` passed: Docker reachable, postgres-test up, Postgres reachable, `.env.test` present, Cargo target dir writable.

Verification:

- `cd web && npx biome check tests/e2e/diff-perf.spec.ts` passed.
- `cd web && npx tsc --noEmit` passed.
- `cd web && npx playwright test tests/e2e/diff-perf.spec.ts --list` passed and discovered the setup project plus the Chromium diff perf spec.
- `cd web && npx playwright test tests/e2e/diff-perf.spec.ts --project=chromium --reporter=list` reached the real DB-backed scenario and printed:

```text
✓  1 [setup] › tests/e2e/auth.setup.ts:5:6 › prepare anonymous auth state
✓  2 [chromium] › tests/e2e/diff-perf.spec.ts:62:5 › captures gated diff performance baselines across PR, commit, and wiki surfaces (11.1s)
```

Caveat: in this detached worker pane, Playwright's configured `webServer` did not exit cleanly after the passing assertions, so the command had to be terminated manually and JSON metric attachments were not flushed to `web/test-results`. Durable numeric baseline values are pending a normal foreground Playwright run where the webServer teardown completes; the committed spec is the safety net that will attach those metrics.
