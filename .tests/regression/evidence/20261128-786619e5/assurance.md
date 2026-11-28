# REGRESSION-C003 · 0.19.0 保障检查

候选 `786619e5b9c17e879c61871b2bd2587d3abc6b62`，macOS arm64，Node 24.22.1。干净检出执行 `pnpm test:assurance` 退出 0。29 个安全、启动、loopback 文件共 329 项通过，macOS Rust 31 项通过，共 0 失败、0 跳过。隔离书库与受控提供方。运行号 `2026-11-28T19-34-36-886Z-9f07ac96`。独立 CLI 进程的宿主准备结果提交与重放已通过。

归档签核文件时追加执行原生源码检查，`exclusive_directory_lock_releases_with_owner` 一次未能立即重取锁。随后定向重跑 1/1 通过，完整的 18 项原生源码检查重跑 18/18 通过。0.18.0 发布前也观察过一次相同断言失败。[历史记录](../../../release-0-18/SUITE.md#已修复的历史失败)
