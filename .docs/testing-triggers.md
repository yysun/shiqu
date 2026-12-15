# Test triggers and cost

The registry is `tests/manifest.json`; `scripts/test-plan.mjs` owns responsibility matching and unions. PR CI and local agents use the same planner. Explicit `covers` paths add direct consumers across domains; a maintainer AST check rejects undeclared production imports. Routine change checks and PRs run source checks. The UI/component and browser suites were retired on 2026-11-14; the current registry has no `browser-e2e` entries. Registered service E2E flows remain available through explicit E2E selection and gates.

## Commands for agents

```bash
pnpm test:related        # inner loop: direct importers, path literals, covers; fast flags
pnpm test:changed --plan
pnpm test:changed
pnpm typecheck
pnpm lint
```

`test:related` is the development inner loop, not an impact check. It selects changed registered tests plus tests whose own file, `tests/` fixtures or imported `client/`/`desktop/` components directly import a changed path, tests whose source names the path, and `covers` consumers. It does not walk through `lib/`/`server/` because shared fixtures make that nearly full coverage. Every selection runs with fast flags and writes no evidence. Path literals match repo-relative and `./`/`../` spellings; template-built paths (such as the CSS names assembled in `desktop-css-scope`) are not recognised. Put flags such as `--plan` before `--files`. An empty selection runs nothing and says so; entries whose imports no longer resolve are selected. Run `test:changed` once before handoff.

`test:changed` includes staged, unstaged and untracked paths relative to HEAD. It tests the current working tree. For a shared checkout, inspect the preview and pass every path belonging to the task with `pnpm test:pr --files <paths...>`; concurrent changes remain outside that task. A clean/failed comparison conservatively selects full source coverage. `pnpm test:pr` without explicit paths reads CI scope or a `BASE...HEAD` diff; it does not assume an arbitrary default branch.

Plan output lists files, execution levels, `fast`/`full` modes, deferred browser files (`deferredBrowser`, currently empty), manual-only suites and unsupported-platform exclusions. Full source fallback excludes browser E2E and every manual-only suite. Use `pnpm test:e2e` for the remaining automatic user flow, `pnpm test:e2e:extended` for the six on-demand extended model E2Es, `pnpm test:models` (or `pnpm test:providers`) for all on-demand provider and controlled-generation tests, `pnpm test:loopback` for local-listener tests, `pnpm test:assurance` for safety/startup/loopback plus native checks, or `pnpm test:pr --full` for every automatic supported JS test. Actual runs retain source identity, batch duration, selected files and exits under `.data/test-plans/`. `native: true` means native source checks are also required; the JS runner does not execute Cargo. `AGENTS.md` documents these rules.

Within each mode, source tests run first with at most two files in parallel. If browser suites are registered again, they run one at a time in a separate Node process. Every selected file still runs once with its original provider/heavy flags and assertions; a failed batch stops the run. Evidence records each batch's runtime class and concurrency.

## Registering tests

- `test:related` runs `covers` consumers whose declared `cost` is `fast`; `standard` and `heavy` consumers are listed as deferred, and browser E2E is always deferred. A changed non-browser test file runs directly, with its full tier only when its declared cost is `standard` or `heavy`. An empty selection runs nothing and proves nothing.
- Register every new test file in `tests/manifest.json` with its `covers` sources, including every `tests/fixtures/*` file it reaches. Declare all direct consumers before scoping a shared fixture or stylesheet to specific tests.
- Tests that use a source path only as planner sample data may set `relatedPathLiterals: false`; their real planner sources stay in `covers`.
- Shared schemas map to their affected domains. Map each new source or script file to a domain in `scripts/test-plan.mjs`: unmapped files keep the conservative safety, startup and tooling fallback scope, but manual-only tests are still excluded from automatic execution.

## Trigger table

Safety and startup assurance suites, including the integrity smoke, tests that bind or connect to real local loopback listeners, and all model/provider-backed contracts and generation flows run on demand only. Use `pnpm test:safety`, `pnpm test:startup`, `pnpm test:loopback` or `pnpm test:models`; `pnpm test:assurance` runs the first three groups and native desktop tests. Model flows are also available through `pnpm test:e2e:extended` for its six service E2Es. Manual-only suites are excluded from change plans, pre-push, CI, release gates and `pnpm test:full`. Other registered JS tests select themselves. Stylesheets, test fixtures and test selection inputs with declared consumers select those tests. Direct selections join any domain coverage required by the same change. Selected tests run once with the full flags for affected files; native consumers request native checks.

| Change responsibility | Additional coverage | Native source checks |
| --- | --- | --- |
| Documentation outside runtime/data/test directories | No automatic tests | No |
| Registered JS test or explicitly owned stylesheet/test input | Changed automatic tests and declared consumers; assurance groups are listed as on demand | Only for declared native consumers |
| Client/public assets and reader helpers | Reader contracts and integration | No |
| Desktop UI and remote/network runtime | Desktop integration | `server/desktop.ts` native consumer and Rust changes: yes |
| CLI startup and invocation | On demand: `pnpm test:startup`; production entry points still select their mapped automatic domains | Shared configuration: only for affected native source |
| Tests binding or connecting to a local loopback listener | On demand: `pnpm test:loopback`; excluded from automatic CI and release gates | No |
| Saved/shared provider settings and configuration | Provider/desktop suites; startup assurance is on demand | Only for affected native source |
| Provider adapter or wire schema/reasoning, model-backed production flows | On demand: `pnpm test:models`; extended model E2Es: `pnpm test:e2e:extended` | No |
| Bundled books, local source readers/parsers and reading inputs | Full ten-file book suite plus discovery consumers | No |
| Discovery/cache/theme matching | Discovery integration and full book group via reading-plan consumers; model-backed E2Es are on demand | No |
| Preparation, storyboard review, frame count, queue, generation or book references | Affected automatic responsibility groups; model-backed E2Es are on demand | Storage upgrade boundaries separately |
| Images, publication and export | Media integration and reference consumers | No |
| Library backup/recovery/maintenance/upgrade | Storage integration; startup assurance is on demand | macOS + Windows |
| Rust source/configuration and desktop resource/runtime scripts | Native module consumers plus applicable desktop/storage JS | macOS + Windows |
| Shared models/API schemas/prompts, DB schema/migrations, dependencies/Node, unclassified test/build/CI infrastructure, unknown paths or failed/empty comparison | All registered source tests, full flags | macOS + Windows |

Known component path patterns are listed in `scripts/test-plan.mjs`. Direct selection requires exact `covers` entries. Every `tests/fixtures/*.mjs` reached from a test, and path-read JSON fixtures, declare their consumers; `tests/test-tiers.test.mjs` checks ownership through `tests/` import edges, so fixture edits select consumers with full flags. Unclassified runtime files, deleted/unregistered tests and fixtures without declared consumers (manual preview harnesses, Python PTY helpers, `images/`) still broaden to full source coverage. Rename detection uses both old and new paths. Documentation inside `data/`, `tests/`, `skills/` and runtime directories is not automatically exempt.

Core changes retain automatic source coverage; model-backed service E2Es run only through `pnpm test:e2e:extended`. Schema/dependency changes deliberately run all automatic source coverage. Browser E2E support remains in the runner, but no browser UI suites are currently registered.

## Initial rollout comparison

These historical counts are files, not runtime test instances. They compare commit `75a1331d3594edb140b13125d3fd278c12a164a5` with the initial registry rollout, before file-level selection was added. Use the current plan command for current counts. Static checks remain on code PRs.

The following counts and elapsed times are historical measurements from the earlier policy. The 2026-11-14 manual-only change means these rows do not predict the current automatic plan.

| Example | Existing PR | New PR JS files | Added behavior |
| --- | --- | ---: | --- |
| README | 1 smoke | 1 | Same smoke policy |
| Client CSS | 86 fast | 82 | Reader browser journeys; skips unrelated process/startup suites |
| `server/claude-runner.ts` | 86 fast + 10 books | 82 | Provider contracts and flows; no full-book scan |
| `server/local-story-discovery.ts` | 86 fast + 10 books | 106 | Discovery consumers and all six extended E2Es |
| `src-tauri/src/runtime.rs` | 86 fast | 82 | Native source tests on macOS/Windows; relevant console journey |
| `lib/system-settings.ts` | 86 fast + 10 books | 97 | Configuration consumers plus macOS/Windows native checks |
| `lib/reader-model.ts` / lockfile / unknown path | 86 fast + 10 books | 172 | Full source qualification and native checks |

Release/tag gates select mapped automatic production flows. Local-server integration appears as an on-demand check when storage, production or media sources are affected; safety, startup, loopback and model checks remain manual-only.

Five adapter contract files were separated from their queued flows. The startup file keeps its pure provider/library precedence matrices; twelve real CLI launch rows now live in `startup-cli-flow.test.mjs`. Original top-level test/matrix statements were compared against the immutable baseline and preserved structurally, with assertions unchanged; a moved comment was translated to Chinese.

## Timing evidence

Local comparisons use disposable snapshots, Node 24.22.1, the same installed dependencies and sequential execution. No desktop preparation, packaging, live models or user libraries are involved. Snapshot source excludes concurrent desktop work. Dependency installation and hosted scheduling are not included. Final source projection matched the candidate for 34 test/CI/agent source files. [Machine-readable measurements](testing-trigger-measurements.json) retain commands/log references and evidence limits. Those measurements predate the 2026-11-14 retirement of automatic safety/startup groups.

| Local workload | Before | After | Test-time change |
| --- | ---: | ---: | ---: |
| Fast command | 22.50s, 86 files | 15.71s, 76 files | 30.2% less |
| Provider-adapter PR | 59.47s = fast + 10 books | 26.09s, 82 files | 56.1% less |

At initial rollout, the provider plan added provider flow coverage while skipping unrelated book and process suites. Fast-command count then was 627 passing runtime cases; the old fast command had 739 passing and one skipped. These historical cases and the 172-file qualification predate the 2026-11-14 move of model-related tests to on-demand execution.

Illustrative hosted scaling of the fast command alone is roughly **120s → 84s**, or **178s → 142s** including the reported 58s overhead, before extra aggregator-job startup and scheduling. This is an estimate, not a measured new PR duration. Reader/core plans gain browser/service coverage and native changes gain cross-platform checks, so these PRs can take longer.

Full-source execution exercised 1,422 cases in 287.13s: 1,419 passed, with three existing lifecycle fixture/synchronization failures. Those were corrected without production/UI changes; both affected browser files then passed all 11 cases, including the release wrapper and all failed branches. The 24 final routing/ownership/runner guards, 627 fast cases, final provider plan, typecheck/lint and 24 native source tests passed. The sole native filtered test still requires prepared bundle resources and remains in release qualification. A late Vite test collision also reproduced on baseline; its fixture now requests and verifies an isolated port, retaining its API/security assertions. Passing unaffected full-run coverage was reused, rather than repeating all long matrices after fixture-only corrections.

The reported hosted baseline is 7s scope + 12s setup + 18s install + 15s typecheck + 6s lint + 120s fast tests, about **178s before any separately selected book suite**. This implementation does not claim to reduce the first 58s. Local elapsed times cannot be substituted directly into hosted estimates; compare test-phase ratios only as a provisional estimate, then verify a hosted run.

## Release regression

A clean macOS `pnpm test:full` can reuse full-mode source batches from the latest successful main push attempt for the exact commit. It verifies the artifact digest, run, attempt, platform, architecture and Node version. Files absent from successful full batches run locally. Missing or invalid evidence falls back to the whole suite. The report lists requested, reused and locally executed files. Use `pnpm test:pr --full` for an entirely local run.

Use `pnpm test:regression` on a clean candidate. Add `--models` when controlled model tests are in scope. The runner splits shared files from assurance and model tests, and runs native checks separately. After failure or interruption, `pnpm test:regression --retry` keeps the original scope and runs failed, unfinished or unverifiable stages. Each run has its own report and logs under `.data/regression/`. Standalone assurance and model commands still run all their own tests.

## CI qualification

A new stable version tag also triggers [npm publishing](npm-publishing.md). Its Actions jobs smoke-test the packaged CLI before publication. The local tag hook enforces the focused release gate.

`Shared checks` requires JavaScript checks and both native jobs on PRs and pushes to main when `native` is true or missing. Manual CI runs the scoped JavaScript checks. On macOS arm64 and Windows x64, the native jobs check formatting and run Rust library tests with pinned Rust 1.93.0 and Node. They use the checked-in desktop HTML with bundle resources disabled. Changes to `config.rs` trigger compilation and the automatic tests. The `config::tests` group stays manual and the bundled runtime test runs during candidate packaging.

Desktop candidate builds require successful Main CI and Shared checks for the exact main push. Each platform independently verifies the job and both steps from that attempt. Verified platforms restore matching Cargo caches when available and run only the bundled runtime test. Missing or ambiguous native evidence triggers formatting and the full automatic library suite on that platform. Cache hits never qualify tests. Both paths require a passing bundled runtime test and installer smoke checks. Desktop tags publish the verified installers. Local regression and assurance retain the full Cargo suite.

The pre-push hook reuses a clean `pnpm release:check` from the same local repository when the tagged commit and toolchain match. Otherwise it runs the check in isolation. For clean candidates, `release:check` verifies both typecheck and lint in the latest Main CI push attempt for that exact SHA. If either step was skipped or cannot be verified, it runs both locally. On macOS, the same attempt must also pass `Affected JavaScript suites` and `Release smoke coverage (macOS)` to reuse smoke results. The latter is set only after successful full-mode batches cover every release file. Otherwise smoke tests run locally. Rust formatting always runs locally. The focused release and npm gates run without a browser or local loopback listener.

Pnpm store caching is retained. There are currently no browser jobs or Chromium cache. Native jobs cache Cargo registry/git/build outputs with OS, architecture, Rust version, lockfiles and Node in the key. These caches do not contain user libraries or credentials. Windows behavior and GitHub scheduling require hosted validation; local macOS evidence does not claim otherwise.
