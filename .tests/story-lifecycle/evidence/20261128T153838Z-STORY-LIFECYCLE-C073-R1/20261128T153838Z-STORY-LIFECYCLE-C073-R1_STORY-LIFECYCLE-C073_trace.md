# Command run 20261128T153838Z-STORY-LIFECYCLE-C073-R1

- Case: STORY-LIFECYCLE-C073
- Command: node --test tests/host-dag-execution-parity.test.mjs tests/production-reader-exit-flows.test.mjs
- Working directory (relative to the test root's workspace): .
- Started: 2026-11-28T15:38:38.746Z
- Finished: 2026-11-28T15:39:04.799Z
- Exit code: 0
- Result: PASS

## stdout (last 40 lines)

```text
✔ a continued revision adopts a paid parent artifact before drawing (163.464458ms)
✔ a continued revision adopts a paid parent artifact after a temporary read interruption (2122.538ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ a new review failure can be released while active, independently of the parent (448.974708ms)
✔ a continued revision waits for a matching parent drawing in flight (2252.598958ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ switching to a fixed length releases the failed automatic frame check (438.593875ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ a queued landscape retry waits for its saved model without reclaiming the job (273.376084ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ a portrait fault leaves an existing partial print visible and independently retryable (352.501167ms)
✔ portrait model recovery is available from both settings and shelf (217.70775ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ failed re-preparation stays retryable on the shelf while the completed story remains readable (172.250708ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ a landscape set starts from saved frames while portrait production is paused and survives metadata edits (428.4435ms)
✔ a temporary read failure offers a recheck of the same landscape set (493.2495ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ an older landscape set retries page two while an unrelated portrait fault remains open (453.831292ms)
✔ a landscape start verifies saved portraits before queueing and accepts a restored reference independently (423.452708ms)
✔ late pause is refused and retry of a previously paused terminal print runs immediately (255.235542ms)
✔ landscape PDF and Letter require a complete set for the latest saved pages after a replan (454.83925ms)
✔ saved landscape sets align with current page order, including sets created before frame keys were recorded (391.184ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ landscape retry disappears from the reader and shelf when its failed page lacks its required portrait (170.876958ms)
codex_generation_error {"code":"INVALID_OUTPUT"}
codex_generation_error {"code":"INVALID_OUTPUT"}
✔ a landscape retry validates only the saved references needed for redraw before authorizing the batch (262.934125ms)
✔ retrying a damaged completed print set runs even when portrait production is paused (444.554083ms)
✔ an authorized landscape print finishes from a restored saved portrait while its portrait fault stays open (235.283958ms)
✔ shelf polling reports a fault that changes no story row (294.617ms)
ℹ tests 66
ℹ suites 0
ℹ pass 66
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 26026.644208
```

## stderr (last 40 lines)

```text

```
