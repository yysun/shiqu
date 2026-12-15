# 制作期间启用同进程阅读器

> 制作期间已排队命令串行等待的规则已由[同库多会话制作](plan-shared-cli-story-runs.md)取代。

Git base: `98534f574ea32710b57fa39fbca4e23a699c47bb`。入口时无未提交改动。

`promote` 等所有命令结束，而临时 run 自建应用并在 finally 关闭。直接去掉等待会出现两个调度器。复用该应用，在已取得故事授权后才允许桌面接管。继续使用认证、版本校验、持锁进程、控制端口和原桌面入口。普通命令仍先收尾；已排队命令顺序执行并在接管后使用共享应用。失败前不改变调度范围和凭据。无迁移、外部依赖、公开协议或单向改动，回退代码即可恢复原顺序。

## Phased Tasks

### 1. 证明长命令阻塞阅读器
- [x] 在 tests/cli-service.test.mjs 的临时书库通过正式 CLI 服务与桌面 stdin，门控模拟制作，先证明旧路径等不到运行中。仅限隔离数据，单场景 30 秒内，禁止外部模型。若无法控制在途任务，停止并复审。

### 2. 将制作中的应用交给桌面
- [x] 修改 server/cli-service.ts、headless-cli.ts 和 desktop.ts。仅在已获派发的 run 期间借用原应用，接入结果确定前协调命令清理，成功后由桌面管理生命周期。取消、端口冲突不触发全局停止或关闭借用的应用，保留忙状态和排队语义。
- [x] 在 server/app.ts、reader-production.ts 复用实时提供方与故事范围权限。提交接入时切换后续工作到桌面配置并解除临时的单故事、仅竖图和全局绘图限制，保留该故事的授权与在途请求。队列读取当前范围。避免命令取消影响已共享的应用。
- [x] 扩展同一测试文件覆盖失败回滚、原命令收尾及下一条命令、停服与有限运行，沿用桌面先启、普通命令、已保存工作和权限测试。同步 .docs/user-guide.md、.docs/development.md、.docs/use-as-skill.md、skills/shiqu/SKILL.md。

### 3. 验证入口与回归
- [x] 运行 pnpm test:changed --plan 和 pnpm test:changed（共享改动用 test:pr --files），pnpm typecheck、pnpm lint，按计划执行原生检查，另跑完整 CLI 服务测试及适用的启动和回环检查。
- [x] 按 .docs/tests/test-desktop-during-cli-run.md 执行隔离场景。对接管竞态、重复派发和退出后损坏共享服务优先排查。

AR risk: non-low — 并发与资源所有权。AR review round: 1; reviewer: new. AR passed: no blocking architecture flaws

旧代码在隔离模型返回前连续五次报告 starting，6 秒未能打开阅读器。新代码已在同一个门控场景通过，另验收中断和停服。

实现里程碑 `7f314cfe`。四项接入回归、完整 CLI 服务套件、类型、lint 和原生源码检查通过。完整影响检查和按需检查见交付记录。

CR risk: non-low — 应用生命周期和并发调度。CR review round: 1; reviewer: reused. CR blocked: CLI 撤销与异步清理之间可能接管已中断的应用，书架返回 503。
CR review round: 2; reviewer: reused. CR fixed: interrupted runs withdraw before shutdown; rerun result passed


TT 复查 65 个文件，734 通过、3 跳过，记录 `.data/test-plans/2026-12-15T15-26-43-396Z-bced2b29/run.json`。按需启动、回环、安全、模型模拟合并执行，815 通过、1 跳过。类型、lint、Rust 格式与原生源码测试通过（17 项，CI 配置排除 14 项）。完整 CLI 套件 25 通过、1 个 Windows 专属跳过。ET 见[验收记录](../../../../tests/test-desktop-during-cli-run.md)。
