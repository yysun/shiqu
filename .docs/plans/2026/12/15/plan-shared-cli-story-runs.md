# 共享 CLI 制作服务

Git base `045ef2f38501fa747a7ed28ab2d5d1cc236de51c`，入口干净。现有 CLI 所有者校验、桌面借用应用、按故事的 beginCliRun 与队列容量足够。范围是同一安装的正常 Codex 会话。无新依赖、表、配置、公开协议或单向变化。旧进程自然退出后使用新代码，回退也等空闲，禁止重放已提交的命令。

## Phased Tasks

### 1. 定位两道阻塞
- [x] 在 tests/cli-service.test.mjs 复用真实 CLI、受控模型及隔离目录。单场景 45 秒内，拦住第一篇，验证会话差异导致发现超时、同环境查询排队。若无法定位或隔离则回到 AR。不读用户库，不发外部请求。

### 2. 同一持锁进程并行受理
- [x] server/cli-service.ts 按运行相关环境比对，排除 Codex 线程、工具、临时 arg0 路径及工作目录等噪声。保留安装、身份和设置路径、可执行路径、模型运行环境、网络与临时凭据隔离。保留验证、启动竞态、备份互斥和无自动重放。
- [x] 在 server/cli-service.ts 和 server/headless-cli.ts 复用已获授权的应用。首次可共享前保留命令顺序，放行排队和后到的故事命令。跟踪共享使用者，处理取消、最后释放与桌面接管竞态。非故事长任务保持原清理保证。避免全局中断他人请求，最后退出或转交桌面只清理一次。
- [x] server/reader-production.ts 用已有各篇运行权限限制 CLI 调度、恢复、派发与清理。保持独立直接运行的范围以及桌面接入后的后台策略。复用生产队列的任务筛选，不增加池容量。
- [x] 扩展已有 tests/cli-service.test.mjs 及其覆盖，验证并发、停点、冲突、中断与退出。同步使用指南、开发指南、技能示例和内置技能。

### 3. 验证同库制作
- [x] pnpm test:changed --plan 后运行 pnpm test:changed（共享时 test:pr --files），pnpm typecheck、pnpm lint，按计划做原生检查。跑完整 CLI 服务、startup、loopback、safety、models。
- [x] 执行 .docs/tests/test-shared-cli-story-runs.md 并记录结果。重点观察第一篇结束时第二篇是否仍可运行、有无额外推演和错误持锁。

AR risk: non-low — 共享进程的凭据隔离、调度授权和退出竞态
AR review round: 1; reviewer: reused
AR passed: no blocking architecture flaws

加入后续生成读取保存设置、未点名的后台故事保护和独占任务排队取消回归。

隔离复现用两个进程连接同一门控模型。旧版 17.1 秒报告 LIBRARY_BUSY，使用相同环境的查询仍未返回。首次修复后两个查询在首篇模型回复前完成。

实现提交 `7a6613a8`。四项新增回归、原桌面制作中接入、类型检查和 lint 通过。完整检查在跑。

CR risk: non-low — 同库并发、绘图配置隔离和服务生命周期
CR review round: 1; reviewer: reused
CR blocked: 已排队故事命令可能持续阻塞，且不同绘图尺寸的会话错误共享服务。

复核中一条独占命令排在两条故事命令之间，后到查询先返回而原队列仍等待整篇。按阶段 2 的放行要求显式保留待处理项，在首篇取得权限时查找全部可借用的命令。另核对运行输入，补上实际绘图使用的 IMAGE_SIZE。两个复现都纳入原 CLI 服务回归。

修正提交 `5a5a645c`。独占命令间排队的故事查询在模型放行前返回，独占命令仍等待。仅更改画幅切换服务，同画幅换线程沿用实例。类型和 lint 复查通过。

CR risk: non-low — 同库调度、绘图配置隔离及桌面接管
CR review round: 2; reviewer: reused
CR fixed: 修复排队故事命令阻塞和绘图尺寸隔离，独立复测两项通过; rerun result passed

复查两项独立复现，放行模型前原队列查询已完成，改变 IMAGE_SIZE 不复用在忙实例。最终版本重跑两个直接使用 cli-service 的手动测试文件，CLI 服务 30 通过、1 Windows 专项跳过，桌面控制 13 通过。

TT 与 ET：pnpm test:changed --plan 报 native: false。首轮 41 文件 545 通过、3 项旧版夹具跳过（2026-12-15T15-43-50-996Z-e9eb298f）。修正后 33 文件 466 通过、2 项旧版夹具跳过（2026-12-15T15-48-10-521Z-e2357d34）。node scripts/test-assurance.mjs startup loopback safety models 共 93 文件，820 通过、1 项 Windows 专项跳过（2026-12-15T15-44-47-565Z-407b2925）。专项运行期间的两项修正已在最终版本单独重跑其两个直接消费者。计数不相加。无外部模型调用。测试用例见 .docs/tests/test-shared-cli-story-runs.md。
