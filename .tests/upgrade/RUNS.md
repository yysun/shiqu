# 书库升级与回退 Test Runs

Append one immutable row per run. A retest receives a new Run ID.

| Run ID | Case ID | Environment | Build | Data | Result | Evidence | Defect / Blocker | Executed At | Executor |
| ------ | ------- | ----------- | ----- | ---- | ------ | -------- | ---------------- | ----------- | -------- |
| 20261127T221307Z-UPGRADE-C001-R1 | UPGRADE-C001 | macOS arm64 / 候选 DMG 内置运行时 / Chrome | 676a5335 | 格式 4、v0.17.0 的三作品隔离书库副本 | PASS | evidence/20261127-676a5335/previous-library.md, evidence/20261127-676a5335/upgrade-c001-shelf.jpg, evidence/20261127-676a5335/upgrade-c001-completed.jpg, evidence/20261127-676a5335/upgrade-c001-revision.jpg, evidence/20261127-676a5335/upgrade-c001-paused.jpg | — | 2026-11-27T22:13:07.895Z | Codex |
| 20261128T194747Z-UPGRADE-C001-R2 | UPGRADE-C001 | macOS arm64 / 候选同字节运行时 / ChatGPT 应用内浏览器 | 786619e5 | v0.18.0 格式 4 三作品隔离副本 | PASS | evidence/20261128-786619e5/previous-library.md | — | 2026-11-28T19:47:47.512Z | Codex 独立签核会话 |
| 20261201T160720Z-UPGRADE-C001-R3 | UPGRADE-C001 | macOS arm64 / 候选原生应用与 ChatGPT 应用内浏览器 | 59f9e4b4 | 公开 0.19.0 格式 4 的独立隔离副本 · 三篇 | PASS | evidence/20261201-59f9e4b4/open-previous.md | — | 2026-12-01T16:07:20.611Z | Codex 发布测试 |
| 20261215T165744Z-UPGRADE-C001-R4 | UPGRADE-C001 | macOS arm64 / 原生 1.0.1 与 CLI | 7206d662 | 1.0.0 隔离书库副本，三篇作品 | PASS | evidence/20261215-7206d662/open-previous.md | — | 2026-12-15T16:57:44.277Z | Codex 独立验收 |
