# Diff View Performance Baseline

Date: 2026-05-25
Worker: worker-1
Plan source: `.omc/plans/diff-view-performance.md` from the leader checkout

## Phase 0 baseline harness

Added `crates/api/benches/diff_perf.rs` as the initial Criterion harness. The first committed benchmark captures JSON serialization cost for the two target payload shapes while later phases wire the same harness to seeded database scenarios:

- PR baseline shape: 100 files / 5,000 visible diff lines
- Commit baseline shape: 500 files / 50,000 visible diff lines

Run:

```bash
./hack/cargo_locked.sh bench -p opengithub-api --bench diff_perf -- --sample-size 10
```

## Phase 0 browser baseline

Added `web/tests/e2e/diff-perf.spec.ts` as an opt-in Playwright/CDP tracing harness. Assertions are gated behind `OPENGITHUB_DIFF_PERF_E2E=1` so ordinary CI does not become timing-flaky.

Run:

```bash
OPENGITHUB_DIFF_PERF_E2E=1 cd web && npm run test:e2e -- tests/e2e/diff-perf.spec.ts
```

## Current baseline numbers

Captured on 2026-05-25 in worker-1 using `./hack/cargo_locked.sh bench -p opengithub-api --bench diff_perf -- --sample-size 10`.

| Scenario | Command | Baseline |
|---|---|---|
| PR payload serialization, 100 files / 5k lines | `cargo bench -p opengithub-api --bench diff_perf` | 619.64 µs mean, 617.09-621.50 µs |
| Commit payload serialization, 500 files / 50k lines | `cargo bench -p opengithub-api --bench diff_perf` | 6.5268 ms mean, 6.5011-6.5585 ms |
| Commit diff browser timing | `OPENGITHUB_DIFF_PERF_E2E=1 npm run test:e2e -- tests/e2e/diff-perf.spec.ts` | opt-in; pending seeded perf run |

## Observability safety net

Added tracing spans around:

- `pull_request_diff_review_for_viewer`
- `repository_commit_detail`
- `wiki_markdown_diff`
