# REGRESSION-C003 · 首次运行临时端口冲突

候选 `59f9e4b4fc64933c46367ff82f4636fac3fff923`，macOS arm64，Node 24.22.1。`pnpm test:assurance` 在 JavaScript 阶段退出 1，342 通过、1 失败、1 条 Windows 专用用例在 macOS 跳过。原生检查尚未开始。运行号 `2026-12-01T14-44-54-512Z-f738a581`。

失败在 `tests/development-local.e2e.mjs` 的 Google 设置场景。Vite 回报 `Port 53655 is already in use`，服务在读回设置前退出。同一候选等其他本地回归结束后单独重跑整组，保留此次结果。
