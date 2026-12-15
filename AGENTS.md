# 项目规则

本文件只列代理必须遵守的规则。工具如何工作、产品约定和历史见 `.docs/`。

## 依赖与命令

- 源码开发、脚本和文档示例用 pnpm；面向发布包和已安装技能的说明默认用 npx。用户指定启动器时沿用其选择。
- 先运行 `nvm use`。pnpm 版本以 `package.json` 的 `packageManager` 为准。安装用 `pnpm install --frozen-lockfile`，增删依赖用 `pnpm add` / `pnpm remove`，`pnpm-lock.yaml` 随之更新，不引入 npm 或 Yarn 锁文件。
- 源码中调用已安装的命令行工具用 `pnpm exec`。

## 检查

- 迭代时运行 `pnpm test:related` 或 `node --test tests/<file>`。它不是影响检查，选中为空时什么也没证明。
- 交付或提交前运行一次 `pnpm test:changed`，先用 `--plan` 预览。共享 checkout 中用 `pnpm test:pr --files <本任务的路径...>`，不为了让检查通过而修改或纳入他人的改动。
- 代码改动运行 `pnpm typecheck` 和 `pnpm lint`。计划报告 `native: true` 时运行对应的原生检查。
- 安全、启动、loopback、模型、书籍和服务 E2E 测试不在自动检查中，需要时按需运行：`pnpm test:safety`、`pnpm test:startup`、`pnpm test:loopback`、`pnpm test:models`、`pnpm test:books`、`pnpm test:e2e --files <路径...>`。
- 新测试登记到 `tests/manifest.json` 并写明 `covers`；新源码或脚本文件在 `scripts/test-plan.mjs` 中映射到责任域。细则见 `.docs/testing-triggers.md`。
- 只改离线建库实验脚本（如 `scripts/experiment-soushen-search.mjs`）时，只验证改动的脚本，使用临时 SQLite 或隔离数据副本。只改提示词正文（`lib/reader-prompts.ts`、`lib/reader-legacy-prompts.ts` 及 `lib/reader-styles.ts` 的画风提示词）时，只运行 manifest 登记的直接消费者和完整性冒烟。两种情况若同时改动了正式流程、共享模块、迁移、提示词拼装或模型调用，按常规规则合并检查范围。

## 代码与界面

- 新增或修改的代码注释用中文。
- 修改 CLI 的命令、输入、行为或流程规则时，在同一变更中同步更新 `skills/shiqu/SKILL.md` 和受影响的使用示例。
- 生成、审核和修订的改进必须经正式制作流程上线。测试和评估工具调用与生产相同的实现，使用隔离数据，不另建功能流水线。
- 桌面 UI 用 `pnpm desktop:preview` 在应用内浏览器中开发和验证，复用已有标签页。
- 只有用户明确要求时才打包或构建桌面应用，日常验证不运行桌面准备或构建命令。
- 遇到 `.DS_Store`（含大小写变体）直接删除，不移走也不备份。

## 界面

- 流程中的操作放在所属流程框或步骤内，靠右对齐。修改后的确认、重试和错误提示紧跟所属步骤，不放到页面别处。
- 流程与任务清单行内的操作（如「开始制作」「继续制作」「重试」、查看、编辑）用文字链接：复用 `StoryFlowAction`（`story-flow-link`），深色画面加 `tone="dark"`，不另写链接样式，也不用大按钮（`yu-primary`）。页面主操作（如「新建故事」「准备故事」）、对话框中的确认与取消、切换类控件、图标按钮，以及设置表单自身的保存和测试仍用按钮。首次制作的「修改故事」面板里，「开始制作」是确认当前设置的主按钮（`yu-primary`）。桌面控制台沿用自身样式。
- 已有共用组件的界面复用该组件，不另写布局，例如制作步骤用 `ProductionTimelineRow`。具体屏幕的布局见 `.docs/development.md` 的「制作流程界面约定」。
- 空间不足时操作整组靠右换行；缺少内容的行或字段不占位。窄屏可缩短可见标签，无障碍名称保留完整名称和当前值。
- 有可见变化的界面调整，默认按 `audit-ui-design` 的视觉证据指南交付前后对比 PDF。原图与 PDF 一并归档到 `.docs/reviews/`。

## 书库与数据

- 绝不对用户书库运行迁移测试或破坏性探测，也不把旧备份直接恢复到使用中的目录。
- 访问书库前经正式数据库初始化调用 `ensureLibraryReady()`。历史表名只用于迁移、导入边界和显式的旧结构夹具。升级必须先有已校验的整库备份，保留其报告路径。
- 新的结构变化写成 `drizzle/` 迁移，同时更新 `db/library-format.json` 的 `latestMigration`。只有支持上一格式的应用必须拒绝新结果时才提高 `schemaVersion`。格式历史见 `.docs/development.md` 的「书库存储与格式兼容」。
- 阅读器 API 路径、Session 类型与模块以及 `session_id` 列保持不变。现行 `liaozhai` 种子行的来源地址和摘录保持为空。
- 用户授权修正书库中单篇已完成作品的标题、梗概等元数据时，若能安全直接改库，在一个事务中只改指定版本的必要字段：写入前核对当前版本、书库就绪状态和任务状态，保留可验证的回滚快照，不改动制作流程、版本、成图和任务完成记录；字段参与任务标识计算时在同一事务中同步关联，提交后读回确认。

## 导出作品

- 用户要求导出故事时，对运行中的应用执行 `pnpm export:story '<故事名或已下载的 ZIP>'`（默认 `http://localhost:3000`，用 `--url` 覆盖），默认保存到 `../awesome-shiqu/works/yysun`。不手工重建故事，不另写渲染器。
- 每篇只保留一个 ZIP。更新的作品替换原路径并保留文件名，即使标题已改；ZIP 输入的故事 ID 变化时，用 `--output` 指定原 ZIP。校验后删除临时文件和替换备份。
- 公开 ZIP 的结构以 `官渡之战.zip` 为准：保留原文和来源、作者及 AI 披露，不含提示词；生产导出的 WebP 保持原样，ZIP 输入不重新编码。
- 有画幅缺图时报告缺失，不省略画幅，也不改导旧版本。核对幅数、图片可读、ZIP 完整以及目标仓库解析器的兼容，并按该仓库的说明校验内容。
- 修改导出脚本时复用生产导出器的运行时，以及 ZIP、文件名、署名、WebP 哈希和 XMP 工具，不在脚本中另写一套。
- 保存导出不代表可以提交、推送或发布。

## 发布

维护者决定发布。代理执行检查、登记证据、提交签核请求，不自行放行或批准。签核记录在 `.tests/release-<版本>/SUITE.md`，规则见 `.tests/TESTING.md`。按下列顺序执行，等待外部任务时推进不依赖其结果的工作。

### 准备候选

1. 一次核对上一标签、远端 main、目标版本是否已占用、推送和工作流权限。合并询问尚缺的候选构建和真实生成授权，已有授权不重复问。正式发布仍须对具体候选签核。
2. 同步 `package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 和 `src-tauri/Cargo.lock` 中 `shiqu-desktop` 的版本，更新 `CHANGELOG.md`。书库格式变化时补充用户指南的升级说明。按「检查」验证后提交到 main 并推送。
3. 等 Main CI 时，按 `.tests/changes/SUITE.md` 整理改动用例和签核范围。安排未参与实现的独立会话准备隔离书库、上一版样本和受控回执。用推送标签的本地仓库或其关联 worktree，检出对应提交，确认工作区干净后执行 `nvm use` 和 `pnpm install --frozen-lockfile`。获准构建桌面后，在该检出先运行一次 `pnpm desktop:prepare`，避免原生测试缺少运行时。准备工作不计为候选验收。
4. main 推送和 PR 在 `native: true` 时均要求 macOS arm64、Windows x64 的 Rust 格式与源码测试通过。Main CI 失败就修复、提交、再等。通过的提交为候选，记下完整 SHA。签核期间只允许追加 `.tests/` 提交。其他改动产生新候选，签核范围内的用例重跑。

### 并行验收

- 经维护者同意，main 推送的 Main CI 通过后立即在 main 手动运行 `desktop-release`。确认 `headSha` 与候选一致，并在运行摘要核对复用的 Main CI 链接，再推送后续测试记录。若提前触发，等同一提交的推送检查通过后重跑失败的核验任务，不另开一轮手动 CI。同一候选已有手动构建时跟踪原运行或复用经核验的成功构件。
- 核对候选构建摘要里的原生检查来源。各平台只复用同一 SHA、同次尝试、相同平台和架构均已核验的格式与源码测试。证据不足的平台补跑格式和自动原生测试。两个平台始终验证包内运行时和安装包冒烟，本地回归保留完整原生测试。
- 安装包构建期间，独立验收会话在干净候选运行 `pnpm test:regression`。C004 在范围内时改用 `pnpm test:regression --models`，保障与受控模型共有的文件只跑一次。其余专项检查另行运行。同机重负载和端口测试错开。
- 核对 `release:check` 输出的 `Recorded successful release:check`、候选完整 SHA 和复用链接。类型检查和 lint 须在最近一次 main 推送的同次尝试中均通过。macOS 上只有 `Release smoke coverage (macOS)` 也通过时才复用冒烟。Rust 格式检查仍在本机执行。`test:full` 只复用该提交已核验的完整模式文件。缺证据时自动在本地补跑，核对本地与复用文件的并集覆盖全套。
- 按 `.data/regression/<运行号>/run.json` 逐关登记结果、来源、耗时和证据。失败或中断后先排查环境，在原检出运行 `pnpm test:regression --retry`，沿用原模型范围，重跑失败、未完成或日志无效的阶段。保留原始失败记录。候选、工具或范围变化时重新开始。
- 各平台安装包一就绪就下载、核对 SHA-256 并开始该平台验收。无需等另一平台，但必须核对两平台构建及冒烟。使用隔离配置、端口和书库，不中断日常任务。真实生成须先取得维护者同意。
- 手动构建成功后运行 `node scripts/desktop-candidate.mjs collect <候选完整 SHA> <运行 ID> <新目录>`。核对两份安装包与实际验收文件的 SHA-256 一致，将生成的 `installers.json` 随验收记录提交到 main 的 `.tests/regression/evidence/YYYYMMDD-<候选八位短哈希>/`。每个候选只保留一个这样的证据目录，安装包留在仓库外。
- 由未实现该改动的会话执行签核用例并登记运行。未运行、INVALID 或构建带后缀的用例继续测试。全部有结果后，一次提交签核请求。先列失败、阻塞、待放行项、未执行分支和残余风险，再随机选一条已通过的 P0 请维护者复核，最后列通过项和证据链接。维护者明确要求跳过签核或放行时，记录要求人、理由和范围，保留原结果。

### 发布与核验

1. 维护者在签核记录中对该候选作出发布决定后，先运行 `node scripts/desktop-candidate.mjs preflight <候选完整 SHA> vX.Y.Z <验收安装包目录>`，用远端 main 的签核证据复查版本、运行、构件有效性和本地安装包摘要。失败时不打标签，先处理缺失或过期的构件，替换安装包须重新验收和签核。确认远端标签仍不存在，执行 `git tag vX.Y.Z <候选完整 SHA>` 并推送标签。保留 pre-push。钩子按标签的完整 SHA 和工具版本核对本地通过记录。命中时跳过安装和重测，换克隆、记录缺失或不匹配时自动在隔离检出运行 `release:check`。
2. 同时跟踪 `desktop-release` 和 `publish-npm`，哪个先完成就先核验哪个。桌面标签只发布已核验的候选安装包，不重新构建。下载两个公开安装包和 `SHA256SUMS.txt`，与签核时的 `installers.json` 逐项核对。npm 核对版本和 `latest`，按公共索引的 `dist.tarball` 下载并与 CI 构件逐字节比对，不用本地文件名拼 URL。索引或下载未同步时退避重查，不重复发布。
3. 两个工作流和公开下载均核验成功后，将标签和证据写入签核记录。按[1.0.1 耗时记录](.tests/release-1-0-1/evidence/20261215-v1.0.1/published.md#耗时)分开记录准备、构建、等待维护者决定和公开可下载的时间，重叠时间不重复计入。标签一经推送不得删除或重推。标签后的工作流失败时，修复后发布下一个补丁版本。
