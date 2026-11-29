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
- 继续采用现有同源及可信局域网边界。Claude 密钥仅发往 Anthropic 官方域名，模型元数据和 Messages 请求都拒绝重定向。密钥不进入浏览器读取、日志、书库或桌面公开状态。本地地址沿用现有 Ollama 本机与容器宿主边界，接受约定的 `/v1` 路径与端口，拒绝凭据、任意路径、查询、片段和重定向，不发送云端密钥。回环只约束拾趣的直接请求目标，运行器仍可能转发。首批 Ollama 按官方说明启用本地模式（`OLLAMA_NO_CLOUD=1` 或等效配置），选择预装本地权重，并在进入生产请求前拒绝可识别的 Ollama 云模型选择。用户指南写明本地执行取决于所选运行器和模型。设置保存和连接检查分别验证配置与模型元数据，遵循已保存值与覆盖优先级，两项操作本身不提交生成请求。[Ollama 云端与本地执行](https://docs.ollama.com/cloud#use-only-local-models) · [关闭 Ollama 云功能](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features)
- S1 依供应商逐项执行，首批交付独立。Google 已明确个人 ACP 订阅限用户直接发提示的交互会话，外部应用注入系统提示、自动循环和队列均超出该范围。拾趣正式制作需要覆盖这些用途的授权。Claude Code 仍需确认集成适用范围与能约束实际计费来源的入口。[Google 对个人 ACP 的说明](https://discuss.ai.google.dev/t/tos-clarification-is-opencode-antigravity-acp-official-agy-acp-in-opencode-permitted-under-the-antigravity-terms-of-service/202970/2)

## Phased Tasks

### 1. 用正式生产契约验证两种请求能处理分镜审核

- [ ] 首个 SS 探针使用一个已核对原文、现有分镜和非空审核约束的短样本。从 `lib/production-dag/calls.ts` 取实际审核请求与校验，走将并入 `server/generation.ts` 的生产适配器。用关闭云功能的预装 Ollama 和隔离配置试一次本机请求，限 30 分钟。Claude 先用可控传输核对协议，并在获准使用隔离 Claude Console 项目后，将一次真实审核请求作为首个 Claude 实机探针。等待授权时可继续确定性和本地工作。两边都以返回完整响应且通过现行校验为通过标准，记录运行器版本、模型、耗时、上下文或截断问题及 schema 适配。失败时暂停依赖该兼容结论的工作，复审模型或适配方案。[Claude JSON Schema 支持范围](https://platform.claude.com/docs/en/build-with-claude/structured-outputs#json-schema-limitations)
- [x] 查验 S1 的官方依据是否覆盖个人授权、队列及续跑，分别记录用户可用范围和待确认项。Claude Code 和 Gemini Antigravity ACP 的已确认范围及队列、续跑的证据缺口见需求。供应商范围和真实用量仍待 S1 验收。

### 2. 接通正式文字生成与绘图分工

- [x] 完成 Messages 和 Chat Completions 适配，覆盖选题与核对、准备、提纲与分镜、审核、修订及已有文字停点。复用生产请求授权、取消、超时、安全错误和回执，不新增制作流水线。校验传入模型及连续的设置更改，让新请求使用新文字配置。发现缓存至少能区分不同本地地址下同名的模型，沿用现有缓存与调用合并机制，不写入密钥。
- [x] 在 `server/app.ts`、`server/provider-snapshot.ts`、制作协调器及相关入口核对实际使用侧就绪条件。通过正式浏览器流程的受控试验和真实离线 CLI 验证无图文字停点。仅保存图片设置和重启不会发图，应用图片设置后仍需授权继续。旧图片快照在独立 CLI 中继续使用原凭据，并复用文字结果。

### 3. 读者能保存和切换提供方

- [x] 将两种选择、模型设置、Claude 密钥与可选图片状态贯通共用设置、CLI `--configure` 和启动覆盖、桌面私有运行传递及浏览器设置。独立夹具覆盖迁移、共享设置读取、修订冲突和密钥替换及移除。旧版 TS/Rust 拒绝 Node 写入的实际 v3 文件，从备份恢复后均读到原版 v2 设置、修订和合成密钥。
- [x] 在现有设置页复用文本、图片、密钥和测试连接组件。分别显示用量来源、当前配置与已保存值。文字专用选项允许暂不设置图片，图片列表仍只有既有图片服务。用 `pnpm desktop:preview` 核对控制台入口，实际表单连接隔离的正式服务。在应用内浏览器核对桌面和窄屏，前后原图和 PDF 已归档。[界面审查](../../../../reviews/2026/11/29/generation-provider-access/review.md)
- [x] 同步 `README.md`、`desktop/README.md`、`.docs/user-guide.md`、`.docs/development.md`、`.env.example` 和 CLI 帮助。同步 `skills/shiqu/SKILL.md` 与 `.docs/use-as-skill.md`，说明旧 Claude CLI 用法、Claude API 赠额与收费、Ollama 本地范围、独立图片设置、文字停点和共享设置回退。

### 4. 用正式入口验收并回归现有配置

- [x] 按[验收场景](../../../../tests/test-generation-provider-access.md)补充现有用例并登记覆盖。通过影响检查、类型检查、lint、原生 32 项、模型 497 项、启动 218 项、本机 loopback 185 项和安全保障检查。新加的端口缓存、实际 307、超时及 Codex 登录目录断言另行定向通过。
- [ ] 验收 Ollama 断网至文字审核并回归已有 Codex 默认或自定义目录、文字和绘图组合、已有 Gemini/OpenAI 密钥及老图片快照。按授权安排一次隔离 Claude API 短故事至审核通过，保留请求和用量回执中的非敏感证据。未获准的真实调用保留待验，不能由 mock 或连接检查替代。仅在 S1 的官方适用范围内执行相应订阅试验，记录已确认的能力与用量。

### 5. 验证订阅运行器的接入前提

- [ ] 核对既有 Claude Code 启动适配器的认证配置。Anthropic 将 `forceLoginMethod` 定义为限制登录方式。拟移除该参数时，同环境的 `auth status` 只证明前一个进程的状态。后续推理进程仍可在 OAuth 过期、撤销或切换后重新选择 Console profile。独立架构复核要求先确认官方支持的认证约束能够覆盖实际推理进程，再改变既有派发或开放界面入口。继续用受控进程验证现有 API 认证拒绝和环境隔离。[登录优先级](https://code.claude.com/docs/en/authentication#anthropic-profiles-and-federation-credentials) · [登录设置](https://code.claude.com/docs/en/settings-reference#forceloginmethod)
- [x] 从 ACP Registry 确认 Google 官方原版二进制来源、归档哈希及 macOS 签名。临时环境禁止出网、系统服务查询和读写真实用户目录。只发送 `initialize` 与 `session/new`，记录能力和未登录错误。后续生产流程仍按 S1 验收。[探针结果](../../../../tests/test-generation-provider-access.md#个人订阅接入探针)
- [x] 用隔离设置处理器提交「关闭生成」的最小保存请求，验证已有模型、独立图片和密钥均可在选回文本服务后复用。「关闭时暂停新派发」继续由正式生产测试覆盖。[界面复测](../../../../reviews/2026/11/29/model-settings-generation-off/review.md)

## 架构审查

AR fixed: clarified local inference, image authorization and Claude credential boundaries; rerun result passed

AR risk: non-low — 共享设置格式、凭据和生产派发边界同时变化。

AR review round: 2; reviewer: reused

独立复审核对了本地云转发边界、浏览器和 CLI 的无图文字入口、仅保存图片设置及重启时的派发行为，以及 Claude 请求的重定向和真实 schema 探针。共享设置升级与真实 Claude 调用的授权仍在相应步骤前确认。本阶段只更新计划及验收文档。

AR blocked: Claude 登录预检无法约束实际推理进程使用的凭据。

AR risk: non-low — 涉及用户计费、原生凭据和生产派发。

AR review round: 3; reviewer: reused.

独立复核确认可以分开执行 Google 断网探针和关闭生成回归。Claude 派发保持现状，现有启动入口和新增受控测试只验证发起前的登录检测。维护者再次确认暂缓真实 Claude API。

## 实现复核

CR passed: no major findings. 第 3 轮独立复核覆盖浏览器地址复位、文字与绘图就绪分工、CLI 旧快照凭据和响应体取消，再核对受控 Claude 审片修订。

CR passed: no major findings. 第 4 轮独立复核核对 Google 离线证据、Claude 认证拒绝用例和关闭生成保存回归。范围涉及凭据和计费，复用原审阅者。

本地和受控验收证据见[验收记录](../../../../tests/test-generation-provider-access.md#验收记录)。真实 Claude API 按维护者决定暂缓。Claude 和 Gemini 个人订阅的正式队列与续跑适用性仍待 S1。
