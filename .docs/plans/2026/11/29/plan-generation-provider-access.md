# 生成服务接入计划

[需求](../../../../reqs/2026/11/29/req-generation-provider-access.md) · [验收场景](../../../../tests/test-generation-provider-access.md)

勘察基线 `70b99a39`。当前共享 checkout 有古典书库任务的在途改动，实施前单独确认本任务基线和编辑范围，保留对方已经改过的文件内容。

SS 基线 `70b99a39`。维护者批准首次保存新提供方时升级为 v3，并明确暂不调用真实 Claude API。A2 的真实账户证据仍待验。

实现提交 `87aad844`。独立检出发现部分新增行暂存位置有误，`51df6ed0` 修复。重新检出后类型检查、10 项定向用例和 Rust 格式检查通过。古典书库改动继续留在共享工作区。

SS 本机探针使用 Ollama 0.24.0、关闭云功能、独立回环端口和 16,384 上下文。首个 `qwen3.5:latest` 请求超过 180 秒，重试和首次 `gemma4:e4b` 均返回可读 JSON，但由正式验收与编辑覆盖校验拒绝。AR 复核后用独立两幅《买椟还珠》样本保持请求与校验不变，`gemma4:e4b` 在 44.3 秒返回，三项校验通过。此次验证分镜审核适配的可行性，完整生产路径为独立验收。

## 设计与边界

- 首批增加两个文字提供方。`claude-api` 使用独立的 Claude Console 密钥和 Anthropic 官方 Messages API，现有环境变量 `claude` 仍指向 Claude Code CLI。`local` 连接本地兼容服务，仅配置 Base URL 和模型 ID，默认 `http://127.0.0.1:11434/v1`，首批实机目标为 Ollama。现有 OpenAI 官方服务继续使用 `/responses`。
- 通过 `server/generation.ts` 的 `ReaderProvider` 接入正式流程，复用 `storyboardGenerator`、现行选题与核对契约、DAG 调用和结果校验。新增适配器只处理请求协议、凭据和响应。Claude 使用 `output_config.format`，本地使用 Chat Completions 的 `response_format`。提供方不接受的 JSON Schema 关键字只在请求边界适配，正式落库校验继续使用完整契约。拒绝、截断和格式错误要保留原有产物与真实停止原因。两种新提供方都记录实际模型和可得的用量。推理参数以已验证的模型能力为准，未发送的档位不记为已使用。
- 两个新选项只负责文字。未选图片服务时，读者可以用现有浏览器入口准备及确认故事，也可以经 `run --until reviewed` 达到文字停点。绘图缺少配置时在所属步骤说明如何设置。全局只读权限、文字就绪及当前绘图选项与版本快照各自按实际用途判断。梳理 `lib/reader-api.ts` 当前检查组合提供方的文字入口、`server/headless-cli.ts` 的停点判定和 `server/reader-production.ts` 的绘图派发，避免两侧互相阻塞。已确认版本继续用原绘图快照和自己的凭据。新的无图版本在读者明确选定并应用图片模型、授权继续前不发图像请求。已有三种图文提供方沿用同服务默认。
- 共享设置由 `lib/system-settings.ts`、`server/system-settings.ts`、`src-tauri/src/config.rs` 和桌面运行输入共同约束。v2 的密钥表只接受 Gemini 和 OpenAI，旧版两端也会拒绝新增设置字段或提供方。计划在首次明确保存新选项时事务升级共享设置，先备份并校验原设置，继续读取未启用新选项的 v2。升级后旧版 CLI 和桌面会拒读该配置，回退须停用占用设置的服务并恢复已核对的升级前配置，升级后新增设置需重新填写。实施触及格式升级前由维护者决定是否接受这一代价。首轮适配探针可使用隔离配置及启动覆盖先行验证。作品库、作品格式和公开导出无迁移。
- 继续采用现有同源及可信局域网边界。Claude 密钥仅发往 Anthropic 官方域名，模型元数据和 Messages 请求都拒绝重定向。密钥不进入浏览器读取、日志、书库或桌面公开状态。本地地址沿用现有 Ollama 本机与容器宿主边界，接受约定的 `/v1` 路径与端口，拒绝凭据、任意路径、查询、片段和重定向，不发送云端密钥。回环只约束拾趣的直接请求目标，运行器仍可能转发。首批 Ollama 按官方说明启用本地模式（`OLLAMA_NO_CLOUD=1` 或等效配置），选择预装本地权重，并在进入生产请求前拒绝可识别的 Ollama 云模型选择。用户指南写明本地执行取决于所选运行器和模型。设置保存和连接检查分别验证配置与模型元数据，读取共享设置，两项操作本身不提交生成请求。[Ollama 云端与本地执行](https://docs.ollama.com/cloud#use-only-local-models) · [关闭 Ollama 云功能](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features)
- 文本与图片的订阅组只提供现有 Codex App Server。Claude 与 Gemini 订阅撤出交付，前期调查归档。Claude 文字使用 Claude Console API 密钥。Gemini 图文沿用 Gemini API 密钥。Claude Code 仅保留受控测试适配。
- DeepSeek 已有正式文字适配器，新增范围是共享选项、模型和凭据。生成沿用 `/responses`，图片走独立提供方。缺失图片密钥时文字仍可审片。无图快照在保存全局图片设置后仍等待用户显式应用图片配置和继续。v3 读取端采用严格的设置 JSON 格式，凭据表也限制了提供方。维护者确认 v3 尚未发布，DeepSeek 纳入同一 v3。首次 v2→v3 保存生成完整 v3 凭据表。已使用开发版旧 v3 的设置库，在首次持久化 DeepSeek 提供方或模型前备份并校验原库，再原子扩充凭据表，版本仍为 v3。回退至旧开发版需停服并恢复原备份。书库无需迁移。 [DeepSeek Responses API](https://api-docs.deepseek.com/api/create-response/)

## Phased Tasks

### 1. 用正式生产契约验证两种请求能处理分镜审核

- [ ] 首个 SS 探针使用一个已核对原文、现有分镜和非空审核约束的短样本。从 `lib/production-dag/calls.ts` 取实际审核请求与校验，走将并入 `server/generation.ts` 的生产适配器。用关闭云功能的预装 Ollama 和隔离配置试一次本机请求，限 30 分钟。Claude 先用可控传输核对协议，并在获准使用隔离 Claude Console 项目后，将一次真实审核请求作为首个 Claude 实机探针。等待授权时可继续确定性和本地工作。两边都以返回完整响应且通过现行校验为通过标准，记录运行器版本、模型、耗时、上下文或截断问题及 schema 适配。失败时暂停依赖该兼容结论的工作，复审模型或适配方案。[Claude JSON Schema 支持范围](https://platform.claude.com/docs/en/build-with-claude/structured-outputs#json-schema-limitations)

### 2. 接通正式文字生成与绘图分工

- [x] 完成 Messages 和 Chat Completions 适配，覆盖选题与核对、准备、提纲与分镜、审核、修订及已有文字停点。复用生产请求授权、取消、超时、安全错误和回执，不新增制作流水线。校验传入模型及连续的设置更改，让新请求使用新文字配置。发现缓存至少能区分不同本地地址下同名的模型，沿用现有缓存与调用合并机制，不写入密钥。
- [x] 在 `server/app.ts`、`server/provider-snapshot.ts`、制作协调器及相关入口核对实际使用侧就绪条件。通过正式浏览器流程的受控试验和真实离线 CLI 验证无图文字停点。仅保存图片设置和重启不会发图，应用图片设置后仍需授权继续。旧图片快照在独立 CLI 中继续使用原凭据，并复用文字结果。

### 3. 读者能保存和切换提供方

- [x] 将两种选择、模型设置、Claude 密钥与可选图片状态贯通共用设置、CLI `--configure` 、桌面私有运行传递及浏览器设置。独立夹具覆盖迁移、共享设置读取、修订冲突和密钥替换及移除。旧版 TS/Rust 拒绝 Node 写入的实际 v3 文件，从备份恢复后均读到原版 v2 设置、修订和合成密钥。
- [x] 在现有设置页复用文本、图片、密钥和测试连接组件。分别显示用量来源、当前配置与已保存值。文字专用选项允许暂不设置图片，图片列表仍只有既有图片服务。用 `pnpm desktop:preview` 核对控制台入口，实际表单连接隔离的正式服务。在应用内浏览器核对桌面和窄屏，前后原图和 PDF 已归档。[界面审查](https://github.com/yysun/shiqu/blob/6370cf3c0d15e8a6c11e7f0b17b6cd9fc8535a4b/.docs/reviews/2026/11/29/generation-provider-access/review.md)
- [x] 同步 `README.md`、`desktop/README.md`、`.docs/user-guide.md`、`.docs/development.md`、`.env.example` 和 CLI 帮助。同步 `skills/shiqu/SKILL.md` 与 `.docs/use-as-skill.md`，说明 Claude API 赠额与收费、Ollama 本地范围、独立图片设置、文字停点和共享设置回退。

### 4. 用正式入口验收并回归现有配置

- [x] 按[验收场景](../../../../tests/test-generation-provider-access.md)补充现有用例并登记覆盖。通过影响检查、类型检查、lint、原生 32 项、模型 497 项、启动 218 项、本机 loopback 185 项和安全保障检查。新加的端口缓存、实际 307、超时及 Codex 登录目录断言另行定向通过。
- [x] 验收 Ollama 断网至文字审核，并以受控测试回归 Codex 默认及自定义登录目录、文字和绘图组合、已有 Gemini/OpenAI 密钥及老图片快照。 [场景 3 至 5 的证据](../../../../tests/test-generation-provider-access.md#验收记录)
- [ ] 得到维护者对真实 Claude API 的授权后，用隔离短故事运行至审核通过并保留非敏感回执。此前的受控测试只覆盖协议和生产流程。真实组织计费与模型输出仍待 A2 验收。

### 5. 模型选择界面复验

- [ ] 恢复界面测试后，核对文本与图片的订阅组都只有 Codex，Claude API 只出现在文本的「API 密钥」组，Gemini 在文本与图片的「API 密钥」组。现有代码已核对，视觉复验继续暂停。 [模型设置复审](https://github.com/yysun/shiqu/blob/6370cf3c0d15e8a6c11e7f0b17b6cd9fc8535a4b/.docs/reviews/2026/11/29/model-selection-reaudit/review.md)
- [x] 用隔离设置处理器提交「关闭生成」的最小保存请求，验证已有模型、独立图片和密钥均可在选回文本服务后复用。「关闭时暂停新派发」继续由正式生产测试覆盖。[界面复测](https://github.com/yysun/shiqu/blob/6370cf3c0d15e8a6c11e7f0b17b6cd9fc8535a4b/.docs/reviews/2026/11/29/model-settings-generation-off/review.md)

### 6. 将已有 DeepSeek API 适配器加入设置

- [x] 给既有共享设置增加可省略的 DeepSeek 模型与独立密钥。Node 写入端复用 v2→v3 的事务和备份，旧开发版 v3 首次写 DeepSeek 值前先备份，进事务后核对版本、修订和凭据表格式，再扩充约束。Rust 读取端和原生启动同步支持。验证普通 v2 保存、首次 v2 和旧 v3 保存、修订冲突、失败回滚及备份恢复。
- [x] 接通文字 API 分组、CLI 配置和桌面启动。正式制作复用 DeepSeek 适配器。旧 DeepSeek 无图快照沿用首次应用图片时暂停的规则，带独立图片服务的旧快照继续使用原图模型。运行受控协议、设置和生产流程，验证独立密钥与实际配置的使用。同步受影响的使用说明。本轮界面核对仅限新布局。
- [x] 桌面、CLI 与开发入口优先使用共同保存的生成设置。清理启动覆盖入口、状态和文案，保留书库路径和端口的启动配置。验收冲突环境值不能改变已保存的有效提供方、模型或密钥。
- [ ] Windows CLI 原生回归。冷启动时仅接受明确提供方及完整模型凭据，浏览器启动支持显式 `--config`。用隔离配置核对 `run` 与故事卡路径、不同调用的短时进程、保存后热切换和「关闭生成」优先。桌面和开发服务保持自己的共享设置。macOS 本地契约与回环结果见 [验收记录](../../../../tests/test-generation-provider-access.md#windows-cli-环境回退)。

- [x] 未保存提供方时 CLI 在支持的系统缺省使用 Codex，覆盖服务启动、独立命令、管理服务与原生 Windows 入口。保存配置继续优先，并验证退出登录时无 API 回退。

### 7. 允许手动保存远程 OpenAI 兼容地址

- [x] 复用现有 `local` 持久化提供方和字段。保留原有 Ollama HTTP 地址规则，并允许带路径的自定义 HTTPS Base URL。沿用已批准的共享 v3 扩展流程，远程密钥使用独立槽。地址变化在同一事务删除旧密钥，只有明确提交的新密钥才随新地址保存。只允许从本机或 CLI 改变远程地址或密钥。Vite 保留原请求 Host 检查。运行时单查询读取地址和密钥。
- [x] 使用同一个文字适配器和生产队列。校验远程 JSON、元数据请求、无重定向、计费派发和图片快照。核对本机模型、CLI 读回、原生设置互读、备份和界面分组。更新使用说明及受控验收，保留原故事的待验收项。

### 8. 统一 Windows、macOS 和 Linux 的 CLI 首次配置

- [x] 沿用 `--configure`、现有保存事务及命令入口。Windows 交互终端首次直接启动时进入配置。不带终端或显式传入 `--config` 时兼容现有临时配置。已保存设置优先。macOS 与 Linux 继续缺省 Codex，`config set --input -` 在三平台使用同一输入。
- [x] 补齐 Claude API 首次交互的默认文字模型，OpenAI 兼容继续提示输入服务端已有的模型 ID。使用隔离目录和合成密钥覆盖平台选项、取消及两次启动，在现有 CLI 进程测试验证私有 stdin、冲突凭据和不回显。沿用现有设置格式和此前批准的 v2 首次保存 Claude 时备份并升级到 v3 的流程。
- [x] 同步 CLI 帮助、使用指南和内置技能。
- [ ] 原生 Windows 验证首启问答、密钥隐藏、取消、保存后重启、显式 `--config` 和无人值守入口。原生 Linux 重跑隔离首启与无人值守场景。 [验收记录](../../../../tests/test-generation-provider-access.md#三平台-cli-首次配置)

## 架构审查

AR fixed: clarified local inference, image authorization and Claude credential boundaries; rerun result passed

AR risk: non-low — 共享设置格式、凭据和生产派发边界同时变化。

AR review round: 2; reviewer: reused

独立复审核对了本地云转发边界、浏览器和 CLI 的无图文字入口、仅保存图片设置及重启时的派发行为，以及 Claude 请求的重定向和真实 schema 探针。共享设置升级与真实 Claude 调用的授权仍在相应步骤前确认。本阶段只更新计划及验收文档。

### 已撤出范围的订阅架构审查

以下是撤出 Claude 与 Gemini 订阅之前的审查记录。订阅接入阻断已从本故事的交付条件移除。

AR blocked: Claude 登录预检无法约束实际推理进程使用的凭据。

AR risk: non-low — 涉及用户计费、原生凭据和生产派发。

AR review round: 3; reviewer: reused.

独立复核确认可以分开执行 Google 断网探针和关闭生成回归。Claude 派发保持现状，现有启动入口和新增受控测试只验证发起前的登录检测。维护者再次确认暂缓真实 Claude API。

AR blocked: Claude Agent SDK 缺覆盖拾趣正式制作的 Anthropic 授权，以及在发送正文前约束实际推理凭据的机制。

AR risk: non-low — 涉及正式派发、用户凭据和计费。

AR review round: 4; reviewer: reused.

SDK 的 `initializationResult().account` 可以在同一进程、发送正文前提供账户快照。`apiKeySource: none` 也可能表示 bearer token 或云提供方。账户快照无法锁定后续请求的凭据，Claude Code 文档明确说明登录到期时可能回退到已保存的 Console profile。新版 `enforceAnthropicSignIn` 只从设备托管策略读取，并接受符合条件的 Enterprise Admin Console 登录，无法作为拾趣普通桌面安装的订阅专用约束。 [SDK TypeScript 参考](https://code.claude.com/docs/en/agent-sdk/typescript) · [登录到期和凭据回退](https://code.claude.com/docs/en/authentication#after-the-login-expires) · [设备托管设置](https://code.claude.com/docs/en/settings-reference#enforceanthropicsignin)

规则复查更正第 4 轮的第一项阻断。Anthropic 的公开文档尚未明确说明，第三方产品通过 SDK 启动原版 Claude Code 并沿用本机登录是否属于必须另行获批的「提供套餐限额」。T3 Code 的相同接法及自动 JSON 调用可从源码验证。OpenCode 对类似接法报告已获自身许可。当时尚未确认拾趣的规则适用性及实际推理的凭据约束。 [T3 Code 的 SDK 调用](https://github.com/pingdotgg/t3code/blob/df2cbe39616c51c8b41c776edbec3bd59c3e3dea/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts#L1886-L1895) · [OpenCode 维护者说明](https://github.com/anomalyco/opencode/pull/58782#issuecomment-6527771235)

## 实现复核

CR passed: no major findings. 第 3 轮独立复核覆盖浏览器地址复位、文字与绘图就绪分工、CLI 旧快照凭据和响应体取消，再核对受控 Claude 审片修订。

CR passed: no major findings. 第 4 轮独立复核核对 Google 离线证据、Claude 认证拒绝用例和关闭生成保存回归。范围涉及凭据和计费，复用原审阅者。

本地和受控验收证据见[验收记录](../../../../tests/test-generation-provider-access.md#验收记录)。真实 Claude API 按维护者决定暂缓。Claude 与 Gemini 订阅均已移出范围。模型选择界面复验继续暂停。


### 本轮复核

AR passed: 保留共享 v3，远程地址和独立密钥在同一事务写入。CLI 缺省仅用于未配置的生成入口，并在接入已运行服务时走同一设置库。

CR passed: no major findings

CR risk: non-low — 正式派发、远程请求、独立密钥与共享配置。
CR review round: 2; reviewer: reused.

VR incomplete: A2 的真实 Claude Console 文字验收继续暂缓。D1 至 D4、C1 和 C2 的受控证据见验收记录。

### 三平台 CLI 首次配置复核

AR passed: no blocking architecture flaws

AR risk: non-low — 首次启动可选择不同 API 账户，须保住保存值优先级。

AR review round: 1; reviewer: reused

CR passed: no major findings

CR risk: non-low — 首次启动及临时凭据影响计费账户。

CR review round: 1; reviewer: reused

VR incomplete: D5 的原生 Windows 无人值守、显式 `--config` 和托管进程隔离待执行。D6 的原生 Windows 交互、密钥隐藏、取消、重启和 Linux 首启、脚本配置待执行。A2 真实 Claude Console 审核与模型分组的完整视觉复验按维护者决定继续暂缓。
