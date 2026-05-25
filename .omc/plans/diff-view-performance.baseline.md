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

- `make doctor` in this detached worker worktree initially failed because `.ralph-setup-done` is intentionally ignored and was not copied into the worker checkout. After copying the leader marker locally for verification, `timeout 20s make SETUP_DONE=.ralph-setup-done doctor` timed out inside Docker discovery before producing health output.
- `npm --prefix web ci` completed successfully to restore local web dependencies.
- `cd web && npx biome check tests/e2e/diff-perf.spec.ts` passed.
- `cd web && npx tsc --noEmit` passed after cleaning stale `.next` generated validator state from the interrupted Playwright run.
- `cd web && npx playwright test tests/e2e/diff-perf.spec.ts --project=chromium --reporter=list` loaded and ran the spec, but failed before baseline values could be captured because the real DB-backed seeder could not get a Postgres pool connection:

```text
Error: Command failed: cargo run --quiet -p opengithub-api --example dashboard_e2e_seed
Error: pool timed out while waiting for an open connection
```

Durable numeric baseline values are therefore pending a healthy local test Postgres on `localhost:55433`. The safety-net spec is committed so the same command will attach JSON metrics as soon as the test DB is reachable.
