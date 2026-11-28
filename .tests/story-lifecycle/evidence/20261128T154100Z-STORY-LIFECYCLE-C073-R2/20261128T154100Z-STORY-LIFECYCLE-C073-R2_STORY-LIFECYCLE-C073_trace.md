# Command run 20261128T154100Z-STORY-LIFECYCLE-C073-R2

- Case: STORY-LIFECYCLE-C073
- Command: node --test tests/host-dag-execution-parity.test.mjs tests/production-reader-exit-flows.test.mjs
- Working directory (relative to the test root's workspace): .
- Started: 2026-11-28T15:41:00.341Z
- Finished: 2026-11-28T15:41:23.678Z
- Exit code: 0
- Result: PASS

## stdout (last 40 lines)

```text
✔ a continued revision adopts a paid parent artifact before drawing (197.68575ms)
✔ a continued revision adopts a paid parent artifact after a temporary read interruption (2139.015625ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ a new review failure can be released while active, independently of the parent (302.790334ms)
✔ a continued revision waits for a matching parent drawing in flight (2166.906125ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ switching to a fixed length releases the failed automatic frame check (342.536916ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ a queued landscape retry waits for its saved model without reclaiming the job (184.61575ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ a portrait fault leaves an existing partial print visible and independently retryable (225.369ms)
✔ portrait model recovery is available from both settings and shelf (92.212959ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ failed re-preparation stays retryable on the shelf while the completed story remains readable (116.104792ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ a landscape set starts from saved frames while portrait production is paused and survives metadata edits (207.410417ms)
✔ a temporary read failure offers a recheck of the same landscape set (208.975375ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ an older landscape set retries page two while an unrelated portrait fault remains open (249.821125ms)
✔ a landscape start verifies saved portraits before queueing and accepts a restored reference independently (212.947333ms)
✔ late pause is refused and retry of a previously paused terminal print runs immediately (201.613458ms)
✔ landscape PDF and Letter require a complete set for the latest saved pages after a replan (419.277958ms)
✔ saved landscape sets align with current page order, including sets created before frame keys were recorded (200.88275ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ landscape retry disappears from the reader and shelf when its failed page lacks its required portrait (169.006417ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ a landscape retry validates only the saved references needed for redraw before authorizing the batch (196.757208ms)
✔ retrying a damaged completed print set runs even when portrait production is paused (276.2075ms)
✔ an authorized landscape print finishes from a restored saved portrait while its portrait fault stays open (322.090959ms)
✔ shelf polling reports a fault that changes no story row (320.807834ms)
ℹ tests 68
ℹ suites 0
ℹ pass 68
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 23310.226375
```

## stderr (last 40 lines)

```text

```
