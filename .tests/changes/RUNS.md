# 版本改动 Test Runs

Append one immutable row per run. A retest receives a new Run ID.

| Run ID | Case ID | Environment | Build | Data | Result | Evidence | Defect / Blocker | Executed At | Executor |
| ------ | ------- | ----------- | ----- | ---- | ------ | -------- | ---------------- | ----------- | -------- |
| 20261127T214742Z-CHANGES-C005-R1 | CHANGES-C005 | macOS / Node 24 / 真实读者组件与隔离 SQLite | 676a5335 | 首次确认、各阶段与 CLI 服务动作 | PASS | evidence/20261127-676a5335/frame-count.md | — | 2026-11-27T21:47:42.816Z | Codex |
| 20261127T214742Z-CHANGES-C007-R1 | CHANGES-C007 | macOS / Node 24 / 隔离 SQLite 和受控模型 | 676a5335 | 28 幅画面事实错误及无变化对照 | PASS | evidence/20261127-676a5335/issue-routing.md | — | 2026-11-27T21:47:42.877Z | Codex |
| 20261127T215035Z-CHANGES-C006-R1 | CHANGES-C006 | Chrome / Node 24 / 正式 API / 隔离 SQLite | 676a5335 | 三个修订字段、过期草稿与无变化 | PASS | evidence/20261127-676a5335/reader-suggestions.md | — | 2026-11-27T21:50:35.041Z | Codex |
| 20261127T215543Z-CHANGES-C002-R1 | CHANGES-C002 | macOS / Chrome 或 Node 24 / 正式服务 / 隔离 SQLite | 676a5335 | continue | PASS | evidence/20261127-676a5335/continue.md | — | 2026-11-27T21:55:43.291Z | Codex |
| 20261127T215543Z-CHANGES-C003-R1 | CHANGES-C003 | macOS / Chrome 或 Node 24 / 正式服务 / 隔离 SQLite | 676a5335 | art-impact | PASS | evidence/20261127-676a5335/art-impact.md | — | 2026-11-27T21:55:43.405Z | Codex |
| 20261127T215543Z-CHANGES-C004-R1 | CHANGES-C004 | macOS / Chrome 或 Node 24 / 正式服务 / 隔离 SQLite | 676a5335 | draft-exits | PASS | evidence/20261127-676a5335/draft-exits.md | — | 2026-11-27T21:55:43.515Z | Codex |
| 20261127T222434Z-CHANGES-C001-R1 | CHANGES-C001 | macOS arm64 候选安装包 / 隔离 Chromium 受控断网 | 676a5335 | GitHub 最新正式发行版 | BLOCKED | evidence/20261127-676a5335/update-check.md, evidence/20261127-676a5335/changes-c001-online.jpg, evidence/20261127-676a5335/changes-c001-network-fixture.png | 安装包原生 WebView 离线分支待验，独立 Chromium 受控界面已通过 | 2026-11-27T22:24:34.191Z | Codex |
| 20261127T223308Z-CHANGES-C001-R2 | CHANGES-C001 | macOS arm64 候选安装包 / 维护者断网复核 | 676a5335 | GitHub 最新正式发行版；旁证为隔离缓存复现 | FAIL | evidence/20261127-676a5335/update-check-offline.md | 断网后显示已是最新版本；隔离 Chromium 复现默认 HTTP 缓存可导致误报 | 2026-11-27T22:33:08.232Z | Yiyi Sun |
| 20261127T225724Z-CHANGES-C001-R3 | CHANGES-C001 | macOS 26.5.1 arm64 / 候选 DMG 原生 WebView | 2ca9d691 | 正式版 v0.17.0；同一原生窗口联网、断网、恢复 | PASS | evidence/20261127-2ca9d691/update-check.md, evidence/20261127-2ca9d691/changes-c001-online.jpg, evidence/20261127-2ca9d691/changes-c001-offline.jpg, evidence/20261127-2ca9d691/changes-c001-recovered.jpg, evidence/20261127-2ca9d691/changes-c001-connectivity.log | — | 2026-11-27T22:57:24.208Z | Codex 独立复测；Yiyi Sun 操作断网与离线点击 |
| 20261127T232404Z-CHANGES-C008-R1 | CHANGES-C008 | macOS arm64 / 本地 0.18.0 内置运行时及源码维护入口 | 9f0e9383 | 隔离书库、4,608 个合成文件、登记回退快照和故障注入 | PASS | evidence/20261127-9f0e9383/backup-cleanup.md | — | 2026-11-27T23:24:04.000Z | Codex 已有隔离验证 |
| 20261128T042043Z-CHANGES-C009-R1 | CHANGES-C009 | macOS arm64 / Node 24.22.1 / CLI 与正式受控服务 | 73d6a181 | 并发冷启动、等待授权、全量与有限运行 | PASS | evidence/20261128-73d6a181/shared-service.md | — | 2026-11-28T04:20:43Z | Codex 独立服务 QA |
| 20261128T042043Z-CHANGES-C010-R1 | CHANGES-C010 | macOS arm64 / 正式桌面控制通道 / 原生控制器 | 73d6a181 | 同库同版接入、停服、强停和重启 | PASS | evidence/20261128-73d6a181/shared-service.md | — | 2026-11-28T04:20:43Z | Codex 独立服务 QA |
| 20261128T042043Z-CHANGES-C012-R1 | CHANGES-C012 | macOS arm64 / CLI 和桌面在线维护 | 73d6a181 | 隔离书库的任务活动与空闲快照 | PASS | evidence/20261128-73d6a181/shared-service.md | — | 2026-11-28T04:20:43Z | Codex 独立服务 QA |
| 20261128T042112Z-CHANGES-C008-R2 | CHANGES-C008 | macOS arm64 / Node 24.22.1 / 正式维护入口 | 73d6a181 | 旧快照、回退引用、隔离故障注入 | PASS | evidence/20261128-73d6a181/backup-cleanup.md | — | 2026-11-28T04:21:12.073Z | Codex 独立读者 QA |
| 20261128T042112Z-CHANGES-C011-R1 | CHANGES-C011 | macOS arm64 / 正式制作和导出 / 受控提供方 | 73d6a181 | 历史和未完成套图、过期操作、丢失参考图 | PASS | evidence/20261128-73d6a181/landscape.md | — | 2026-11-28T04:21:12.073Z | Codex 独立读者 QA |
| 20261128T193851Z-CHANGES-C013-R1 | CHANGES-C013 | macOS arm64 / 正式 CLI、Reader API、导出及受控队列 | 786619e5 | 隔离书库、受控图像及原创与网页样本 | PASS | evidence/20261128-786619e5/production.md | — | 2026-11-28T19:38:51Z | Codex 独立签核会话 |
| 20261128T193851Z-CHANGES-C015-R1 | CHANGES-C015 | macOS arm64 / 正式 CLI、Reader API、导出及受控队列 | 786619e5 | 隔离书库、受控图像及原创与网页样本 | PASS | evidence/20261128-786619e5/production.md | — | 2026-11-28T19:38:51Z | Codex 独立签核会话 |
| 20261128T193851Z-CHANGES-C016-R1 | CHANGES-C016 | macOS arm64 / 正式 CLI、Reader API、导出及受控队列 | 786619e5 | 隔离书库、受控图像及原创与网页样本 | PASS | evidence/20261128-786619e5/production.md | — | 2026-11-28T19:38:51Z | Codex 独立签核会话 |
| 20261128T194747Z-CHANGES-C014-R1 | CHANGES-C014 | macOS arm64 / 候选同字节运行时 / ChatGPT 应用内浏览器 | 786619e5 | 完整、部分、空横图套图隔离库 | PASS | evidence/20261128-786619e5/landscape-preview.md | — | 2026-11-28T19:47:47.429Z | Codex 独立签核会话 |
| 20261201T153352Z-CHANGES-C018-R1 | CHANGES-C018 | macOS arm64 / 候选源码与同版阅读器 / 受控回执 | 59f9e4b4 | 隔离书库及测试回执 | PASS | evidence/20261201-59f9e4b4/controlled.md | — | 2026-12-01T15:33:52.080Z | Codex 发布测试 |
| 20261201T153352Z-CHANGES-C021-R1 | CHANGES-C021 | macOS arm64 / 候选源码与同版阅读器 / 受控回执 | 59f9e4b4 | 隔离书库及测试回执 | PASS | evidence/20261201-59f9e4b4/controlled.md | — | 2026-12-01T15:33:52.126Z | Codex 发布测试 |
| 20261201T153352Z-CHANGES-C022-R1 | CHANGES-C022 | macOS arm64 / 候选源码与同版阅读器 / 受控回执 | 59f9e4b4 | 隔离书库及测试回执 | PASS | evidence/20261201-59f9e4b4/controlled.md | — | 2026-12-01T15:33:52.176Z | Codex 发布测试 |
| 20261201T153849Z-CHANGES-C020-R1 | CHANGES-C020 | macOS arm64 / 同版 CLI 与阅读器 / 受控正文与回执 | 59f9e4b4 | 本机合成选题与候选选材隔离库 | PASS | evidence/20261201-59f9e4b4/controlled.md | — | 2026-12-01T15:38:49.030Z | Codex 发布测试 |
| 20261201T154316Z-CHANGES-C017-R1 | CHANGES-C017 | macOS arm64 / 0.19.0 与 1.0.0 CLI / 候选 DMG 包内阅读器 | 59f9e4b4 | 合成设置、独立的 v2 备份及回退目录 | PASS | evidence/20261201-59f9e4b4/controlled.md | — | 2026-12-01T15:43:16.172Z | Codex 发布测试 |
| 20261201T155016Z-CHANGES-C019-R1 | CHANGES-C019 | macOS arm64 / 候选 DMG 与 npm CLI / 本机 Ollama | 59f9e4b4 | 两个隔离配置目录与公开向量包 | PASS | evidence/20261201-59f9e4b4/controlled.md | — | 2026-12-01T15:50:16.480Z | Codex 发布测试 |
| 20261215T163813Z-CHANGES-C023-R1 | CHANGES-C023 | macOS arm64 / Node 24.22.1 | 7206d662 | 同库多进程与受控队列 | PASS | evidence/20261215-7206d662/service.md | — | 2026-12-15T16:38:13Z | Codex 独立验收 |
| 20261215T163813Z-CHANGES-C024-R1 | CHANGES-C024 | macOS arm64 / Node 24.22.1 | 7206d662 | 桌面服务接管及恢复 | PASS | evidence/20261215-7206d662/service.md | — | 2026-12-15T16:38:13Z | Codex 独立验收 |
| 20261215T163813Z-CHANGES-C026-R1 | CHANGES-C026 | macOS arm64 / Node 24.22.1 | 7206d662 | 选题关联的两种核实状态 | PASS | evidence/20261215-7206d662/service.md | — | 2026-12-15T16:38:13Z | Codex 独立验收 |
| 20261215T163813Z-CHANGES-C027-R1 | CHANGES-C027 | macOS arm64 / Node 24.22.1 | 7206d662 | 首批与续批分镜输入 | PASS | evidence/20261215-7206d662/service.md | — | 2026-12-15T16:38:13Z | Codex 独立验收 |
| 20261215T165346Z-CHANGES-C025-R1 | CHANGES-C025 | macOS arm64 / Playwright Chrome | 7206d662 | 预设和自定义主题 | PASS | evidence/20261215-7206d662/themes.md | — | 2026-12-15T16:53:46.043Z | Codex 独立验收 |
