# 自动回归关卡 Test Runs

Append one immutable row per run. A retest receives a new Run ID.

| Run ID | Case ID | Environment | Build | Data | Result | Evidence | Defect / Blocker | Executed At | Executor |
| ------ | ------- | ----------- | ----- | ---- | ------ | -------- | ---------------- | ----------- | -------- |
| 20261127T214431Z-REGRESSION-C003-R1 | REGRESSION-C003 | macOS arm64 / Node 24 / Rust 1.93 | 41f60106 | 命令自带隔离目录 | FAIL | evidence/20261127-41f60106/assurance.md | 原生目录锁在释放后未立即重新取得 | 2026-11-27T21:44:31.068Z | Codex |
| 20261127T214431Z-REGRESSION-C004-R1 | REGRESSION-C004 | macOS arm64 / Node 24 / 受控提供方 | 41f60106 | 模型套件隔离样本 | FAIL | evidence/20261127-41f60106/models.md | 结构无变化时的旧状态断言超时 | 2026-11-27T21:44:31.108Z | Codex |
| 20261127T214742Z-REGRESSION-C001-R1 | REGRESSION-C001 | macOS arm64 / Node 24 / Rust 1.93 | 676a5335 | 发布门禁隔离样本 | PASS | evidence/20261127-676a5335/release-check.md | — | 2026-11-27T21:47:42.539Z | Codex |
| 20261127T214742Z-REGRESSION-C003-R2 | REGRESSION-C003 | macOS arm64 / Node 24 / Rust 1.93 | 676a5335 | 安全、启动、loopback 和原生隔离样本 | PASS | evidence/20261127-676a5335/assurance.md | — | 2026-11-27T21:47:42.582Z | Codex |
| 20261127T215034Z-REGRESSION-C002-R1 | REGRESSION-C002 | macOS arm64 / Node 24 | 676a5335 | 全部自动测试及历史格式隔离样本 | PASS | evidence/20261127-676a5335/full.md | — | 2026-11-27T21:50:34.955Z | Codex |
| 20261127T215035Z-REGRESSION-C004-R2 | REGRESSION-C004 | macOS arm64 / Node 24 / 受控模型 | 676a5335 | 67 个受控模型与生成流程套件文件 | PASS | evidence/20261127-676a5335/models.md | — | 2026-11-27T21:50:35.000Z | Codex |
| 20261127T221019Z-REGRESSION-C005-R1 | REGRESSION-C005 | GitHub Actions macOS arm64 和 Windows x64 | 676a5335 | 构建 46072460303 的两个安装包 | PASS | evidence/20261127-676a5335/desktop-builds.md | — | 2026-11-27T22:10:19.674Z | Codex |
| 20261127T225355Z-REGRESSION-C005-R2 | REGRESSION-C005 | GitHub Actions macOS arm64 和 Windows x64 | 2ca9d691 | Desktop release 46077863287 的 DMG 与 EXE | PASS | evidence/20261127-2ca9d691/desktop-builds.md | — | 2026-11-27T22:53:55.436Z | GitHub Actions / Codex 核对 |
| 20261128T001324Z-REGRESSION-C005-R3 | REGRESSION-C005 | GitHub Actions macOS arm64 和 Windows x64 | 4e1d1af2 | Desktop release 46085430409 的 DMG 与 EXE | PASS | evidence/20261128-4e1d1af2/desktop-builds.md | — | 2026-11-28T00:13:24.000Z | GitHub Actions / Codex 核对 |
| 20261128T041628Z-REGRESSION-C001-R2 | REGRESSION-C001 | macOS arm64 / Node 24.22.1 / Rust 1.93.0 | 928f71d2 | 发布门禁隔离夹具 | PASS | evidence/20261128-928f71d2/release-check.md | — | 2026-11-28T04:16:28Z | Codex 独立读者 QA |
| 20261128T041712Z-REGRESSION-C003-R3 | REGRESSION-C003 | macOS arm64 / Node 24.22.1 | 928f71d2 | 安全、启动与 loopback 隔离夹具 | FAIL | evidence/20261128-928f71d2/assurance.md | CLI 共享服务测试缺少七条 covers 声明，触发两项测试注册契约失败 | 2026-11-28T04:17:12Z | Codex 独立服务 QA |
| 20261128T041819Z-REGRESSION-C002-R2 | REGRESSION-C002 | macOS arm64 / Node 24.22.1 | 928f71d2 | 71 个自动测试文件的隔离样本 | PASS | evidence/20261128-928f71d2/full.md | — | 2026-11-28T04:18:19.552Z | Codex 独立读者 QA |
| 20261128T041917Z-REGRESSION-C001-R3 | REGRESSION-C001 | macOS arm64 / Node 24.22.1 / Rust 1.93.0 | 73d6a181 | 发布门禁隔离夹具 | PASS | evidence/20261128-73d6a181/release-check.md | — | 2026-11-28T04:19:17Z | Codex 独立读者 QA |
| 20261128T042043Z-REGRESSION-C003-R4 | REGRESSION-C003 | macOS arm64 / Node 24.22.1 / Rust 1.93.0 | 73d6a181 | 29 个 JavaScript 测试文件与原生隔离夹具 | PASS | evidence/20261128-73d6a181/assurance.md | — | 2026-11-28T04:20:43Z | Codex 独立服务 QA |
| 20261128T042112Z-REGRESSION-C002-R3 | REGRESSION-C002 | macOS arm64 / Node 24.22.1 | 73d6a181 | 71 个自动测试文件的隔离样本 | PASS | evidence/20261128-73d6a181/full.md | — | 2026-11-28T04:21:12.073Z | Codex 独立读者 QA |
| 20261128T043417Z-REGRESSION-C005-R4 | REGRESSION-C005 | GitHub Actions macOS arm64 和 Windows x64 | 73d6a181 | Desktop release 46107013543 的 DMG 与 NSIS EXE | PASS | evidence/20261128-73d6a181/desktop-builds.md | — | 2026-11-28T04:34:17Z | GitHub Actions / Codex 构件复核 |
| 20261128T192711Z-REGRESSION-C001-R4 | REGRESSION-C001 | macOS arm64 / Node 24.22.1 / 候选干净检出 | 06ee54c7 | 正式发布门禁隔离夹具 | PASS | evidence/20261128-06ee54c7/release-check.md | — | 2026-11-28T19:27:11Z | Codex 独立签核会话 |
| 20261128T193124Z-REGRESSION-C002-R4 | REGRESSION-C002 | macOS arm64 / Node 24.22.1 / 候选干净检出 | 06ee54c7 | 正式回归隔离夹具 | PASS | evidence/20261128-06ee54c7/full.md | — | 2026-11-28T19:31:24Z | Codex 独立签核会话 |
| 20261128T193120Z-REGRESSION-C003-R5 | REGRESSION-C003 | macOS arm64 / Node 24.22.1 / 候选干净检出 | 06ee54c7 | 安全、启动、loopback、原生隔离夹具 | PASS | evidence/20261128-06ee54c7/assurance.md | — | 2026-11-28T19:31:20Z | Codex 独立签核会话 |
| 20261128T193132Z-REGRESSION-C004-R3 | REGRESSION-C004 | macOS arm64 / Node 24.22.1 / 候选干净检出 | 06ee54c7 | 模型与生成流程隔离夹具 | FAIL | evidence/20261128-06ee54c7/models.md | evidence/20261128-06ee54c7/models.md | 2026-11-28T19:31:32Z | Codex 独立签核会话 |
| 20261128T193459Z-REGRESSION-C001-R5 | REGRESSION-C001 | macOS arm64 / Node 24.22.1 / 候选干净检出 | 786619e5 | 正式隔离夹具与受控提供方 | PASS | evidence/20261128-786619e5/release-check.md | — | 2026-11-28T19:34:59Z | Codex 独立签核会话 |
| 20261128T193727Z-REGRESSION-C003-R6 | REGRESSION-C003 | macOS arm64 / Node 24.22.1 / 候选干净检出 | 786619e5 | 正式隔离夹具与受控提供方 | PASS | evidence/20261128-786619e5/assurance.md | — | 2026-11-28T19:37:27Z | Codex 独立签核会话 |
| 20261128T193729Z-REGRESSION-C004-R4 | REGRESSION-C004 | macOS arm64 / Node 24.22.1 / 候选干净检出 | 786619e5 | 正式隔离夹具与受控提供方 | PASS | evidence/20261128-786619e5/models.md | — | 2026-11-28T19:37:29Z | Codex 独立签核会话 |
| 20261128T193851Z-REGRESSION-C002-R5 | REGRESSION-C002 | macOS arm64 / Node 24.22.1 / 候选干净检出 | 786619e5 | 全量回归隔离夹具 | PASS | evidence/20261128-786619e5/full.md | — | 2026-11-28T19:38:51Z | Codex 独立签核会话 |
| 20261128T195141Z-REGRESSION-C005-R5 | REGRESSION-C005 | GitHub Actions / macOS arm64 与 Windows x64 / 下载后校验 | 786619e5 | 包内空书库冒烟，受控设置 | PASS | evidence/20261128-786619e5/desktop-builds.md | — | 2026-11-28T19:51:41.099Z | Codex 独立签核会话 |
| 20261201T144431Z-REGRESSION-C004-R5 | REGRESSION-C004 | macOS arm64 / Node 24.22.1 / 受控提供方 | 59f9e4b4 | 模型和正式生成流程隔离夹具 | PASS | evidence/20261201-59f9e4b4/models.md | — | 2026-12-01T14:44:31.157Z | Codex |
| 20261201T144440Z-REGRESSION-C001-R6 | REGRESSION-C001 | macOS arm64 / Node 24.22.1 / Rust 1.93.0 | 59f9e4b4 | 发布门禁隔离夹具 | PASS | evidence/20261201-59f9e4b4/release-check.md | — | 2026-12-01T14:44:40.290Z | Codex |
| 20261201T144454Z-REGRESSION-C003-R7 | REGRESSION-C003 | macOS arm64 / Node 24.22.1 | 59f9e4b4 | 安全、启动与 loopback 隔离夹具 | FAIL | evidence/20261201-59f9e4b4/assurance-port.md | 测试启动时临时端口已占用 | 2026-12-01T14:44:54.512Z | Codex |
| 20261201T144455Z-REGRESSION-C002-R6 | REGRESSION-C002 | macOS arm64 / Node 24.22.1 | 59f9e4b4 | 全量回归隔离夹具 | PASS | evidence/20261201-59f9e4b4/full.md | — | 2026-12-01T14:44:55.543Z | Codex |
| 20261201T144828Z-REGRESSION-C003-R8 | REGRESSION-C003 | macOS arm64 / Node 24.22.1 / Rust 1.93.0 | 59f9e4b4 | 安全、启动、loopback 和原生隔离夹具 | PASS | evidence/20261201-59f9e4b4/assurance.md | — | 2026-12-01T14:48:28.941Z | Codex |
| 20261201T153848Z-REGRESSION-C005-R6 | REGRESSION-C005 | GitHub Actions / macOS arm64、Windows x64 | 59f9e4b4 | 手动候选构件及包内隔离冒烟 | PASS | evidence/20261201-59f9e4b4/desktop-builds.md | — | 2026-12-01T15:38:48.967Z | GitHub Actions / Codex 核对 |
| 20261215T163814Z-REGRESSION-C001-R7 | REGRESSION-C001 | macOS arm64 / Node 24.22.1 | 7206d662 | 干净检出及隔离发布夹具 | PASS | evidence/20261215-7206d662/release-check.md | — | 2026-12-15T16:38:14Z | Codex 独立验收 |
| 20261215T163839Z-REGRESSION-C002-R7 | REGRESSION-C002 | macOS arm64 / Node 24.22.1 | 7206d662 | 78 个自动测试文件及隔离夹具 | PASS | evidence/20261215-7206d662/full.md | — | 2026-12-15T16:38:39Z | Codex 独立验收 |
| 20261215T164153Z-REGRESSION-C003-R9 | REGRESSION-C003 | macOS arm64 / Node 24.22.1 | 7206d662 | 安全、启动与本机服务隔离夹具 | FAIL | evidence/20261215-7206d662/assurance-timeout.md | CLI 多命令回执用例超时，退出码 1，未执行原生检查 | 2026-12-15T16:41:53Z | Codex 独立验收 |
| 20261215T164611Z-REGRESSION-C003-R10 | REGRESSION-C003 | macOS arm64 / Node 24.22.1 | 7206d662 | 隔离检出，未生成运行时资源 | BLOCKED | evidence/20261215-7206d662/assurance-runtime.md | 原生编译缺少 desktop/resources/runtime，退出码 101 | 2026-12-15T16:46:11Z | Codex 独立验收 |
| 20261215T164907Z-REGRESSION-C003-R11 | REGRESSION-C003 | macOS arm64 / Node 24.22.1 | 7206d662 | 独立检出与按候选生成的桌面资源 | PASS | evidence/20261215-7206d662/assurance.md | — | 2026-12-15T16:49:07Z | Codex 独立验收 |
| 20261215T165111Z-REGRESSION-C004-R6 | REGRESSION-C004 | macOS arm64 / Node 24.22.1 | 7206d662 | 受控回执与模拟 CLI | PASS | evidence/20261215-7206d662/models.md | — | 2026-12-15T16:51:11Z | Codex 独立验收 |
| 20261215T165449Z-REGRESSION-C005-R7 | REGRESSION-C005 | GitHub Actions / macOS arm64、Windows x64 | 7206d662 | 手动构建、安装、包内冒烟与下载校验 | PASS | evidence/20261215-7206d662/desktop-builds.md | — | 2026-12-15T16:54:49.034Z | GitHub Actions / Codex 独立核对 |
