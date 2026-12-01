# REGRESSION-C003 · 保障检查复跑

候选 `59f9e4b4fc64933c46367ff82f4636fac3fff923`，macOS arm64，Node 24.22.1，Rust 1.93.0。等待并行的其他本地回归结束后，保持工作区干净并单独运行 `pnpm test:assurance`，退出码 0。29 个安全、启动和 loopback 文件共 343 项通过，1 条 Windows 专用用例跳过，macOS 原生另有 31 项通过，0 失败、0 取消。

运行号 `2026-12-01T14-48-28-941Z-734b87c9`。此前临时端口冲突的 Google 设置场景和原生目录锁场景均通过。使用各用例生成的隔离书库、配置和回执。 [首次运行](assurance-port.md)
