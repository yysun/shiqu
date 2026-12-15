---
name: shiqu
description: 根据拾趣的数据契约与业务规则，自主编写任务程序，完成故事选题、制作、编辑、书库分析和批量整理，并预览、导出或维护作品。适用于明确使用拾趣的任务。
---

# 拾趣任务契约

根据用户目标和已保存状态决定操作，自主编写并运行本次任务需要的程序。筛选、分组、比较、报告和批量调度由你实现，不必为每种任务寻找专用命令；简单任务可以直接调用现有操作。

程序通过拾趣现有生产入口读取、保存和执行，不重写状态机、模型调用、审核、版本管理、媒体编码或导出逻辑，不直接改 SQLite 或媒体文件。当前公开入口是 CLI 子命令；没有公开 SDK，不依赖 npm 缓存路径或未导出的内部模块。无需手动启动桌面或浏览器。普通书库命令会按书库发现本机服务，空闲时自动启动，未被桌面接管时仅在本机运行并在命令结束后自动退出。不带子命令会启动常驻浏览器服务。

## 执行环境与协议

- 独立桌面技能先检查本次加载 SKILL.md 同目录的 `.shiqu-runtime.json`：schemaVersion 为 1、source 为 `@apprun/shiqu/desktop`、appVersion 与 `.shiqu-skill.json` 的安装版本一致，文件 SHA-256 匹配安装记录的 runtimeSha256。command 是两个绝对路径组成的 Node/CLI 参数数组；确认路径存在并通过 `help --json` 核对版本后，后续命令沿用该入口，无需系统 npm/npx。不要拼接 shell 命令。记录失效时报告并正常重启桌面以重新登记，不隐式安装运行环境；只有环境已有 Node 24/npm 且用户选择该入口时才使用 npx。

- 没有有效桌面内置入口时，使用 Node 24 及随附的 npm/npx。通过发布包安装的技能默认用 `npx --yes @apprun/shiqu` 调用 CLI；版本确定后使用 `npx --yes @apprun/shiqu@<version>`，版本选择见下方“版本检查与更新”。`skill install` 只安装技能正文与版本记录，不安装 pnpm 或全局 shiqu 命令。
- 源码项目沿用该源码目录的 `pnpm cli`；用户明确已安装 `shiqu` 命令或指定 `pnpm dlx` 等入口时沿用其选择。用户指定版本和项目版本锁优先，不因安装了技能就切换启动器或要求安装 pnpm。先读取所选入口的 `help --json`，核对 appVersion、当前输入与可用操作；下面是稳定语义，不是完整输入 Schema。
- 所有书库操作使用同一绝对路径：显式 `--data-dir` 优先，其次 `SHIQU_DATA_DIR`、已保存位置和默认书库。首次访问自动建库并迁移，无需先 init；不因此更改默认位置或模型配置。同版本的桌面或浏览器服务运行时，CLI 直接使用它持有的书库和生成设置。查询、导入、选题、制作、修订、恢复、复制和导出均无需关闭服务。同一安装和运行环境下，多个 Codex 会话可在同一书库同时创建和制作不同故事。每篇单独执行 `run`，沿用各自的 `--until`。同篇冲突时先用 `stories get ID` 查看进度。遇到 `LIBRARY_BUSY` 时检查旧版服务、运行环境和维护占用，保留目标书库，不另建临时库绕过。
- 自主程序使用进程 API 的可执行文件与参数数组，JSON 经 `--input -` 的 stdin 或私有文件传入；不要把标题、路径、原文、提示词拼接成 shell 命令。沿用入口及其工作目录，处理 stdout 与 stderr，设置有限超时。同一书库的写入和制作调用串行执行。只有显式制作命令调用模型。CLI 保存和有限制作的等待意图保留在书库，同版本重启仍需明确继续：CLI 读取仍显示原状态，`run` 直接推进；桌面和浏览器把该故事显示为「已保存，等待继续」，用户在那里「继续制作」也会解除等待。服务停止时会中断进行中的 `run` 并返回 `INTERRUPTED`，`details.resumesAfterRestart` 说明结果：`--until completed` 且已开始派发时为 true，服务重启后按原授权续跑，无需再次 `run`；有限运行、开始派发前被中断、用户中断或超时为 false。停服发生在开始派发前时，故事沿用原来的授权和等待状态；其他中断保留停点，可用 `run` 继续。已保存的结果均保留。空闲可在线备份，有在途任务时报告等待，不中断当前处理。`preview` 和 `export` 只读已升级书库，可与正在运行的拾趣服务并行。
- 子命令 stdout 为一个 JSON 信封：成功 `{schemaVersion:1,ok:true,data:...}`，失败 `{schemaVersion:1,ok:false,error:{code,message,details?}}`；日志在 stderr。检查退出码、信封及业务结果。`skill show` 默认是 Markdown，带 `--json` 才是信封。不要把非零退出的 JSON 丢弃，也不要把退出码 0 或 `ok:true` 当作故事完成。
- CLI 子命令无交互，所有询问、检查点和阶段选择由本技能在对话中处理；不要向 CLI 发送终端按键或等待它提问。
- 同版本桌面可以接入 CLI 启动的服务。已开的浏览器服务沿用原设置和 URL；短时 CLI 服务正在执行故事 `run` 时，可直接启动同版桌面阅读器查看进度，无需中断或重发命令。后续步骤按桌面设置和本版绘图快照运行，有限运行仍保留指定停点。其他临时命令先收尾。从原 CLI 终端正常停服后，桌面也显示已停止。收到 `SERVICE_BUSY` 时等服务就绪后重试。停服中断 `books cards` 或 `books index` 时返回 `INTERRUPTED`，已保存的内容保留。
- 查书和原文使用随包安装的原文和故事卡。用 `catalog` 或 `books` 核对书目。需要预制向量时，确认本机 Ollama 与 `qwen3-embedding:0.6b` 后执行 `books install-vectors`，重启已有服务后在嵌入设置启用向量检索。拾趣确定向量版本和安装目录，`--data-dir` 指向作品数据。用户也可在拾趣的嵌入设置按书自建本地索引。
- 浏览器服务可在「设置 → 生成服务与模型」通过本机或可信局域网地址修改共享提供方、模型、推理和密钥，保存后用于新任务，无需重启；LAN 设备共享配置权限，互联网隧道和跨站页面不开放此入口，已存密钥不返回。CLI 和设置页优先使用同一份保存配置。三平台脚本用 `config set --input -` 从私有标准输入保存。有人值守时可用 `--configure`，Windows 第一次直接从终端启动也会询问生成服务。未保存配置的 Windows 无人值守启动仍支持 `SHIQU_AI_PROVIDER` 及配套凭据，浏览器服务也可显式读取私有 `--config` 文件。远程 OpenAI 兼容地址和密钥通过设置页或 `config set` 保存。新生产步骤固定同一提供方实例，修改配置不重启、取消或重跑在途步骤。
- 继续使用已保存的提供方与模型；缺配置时查当前 `config` 帮助。密钥仅经已有环境、私有 JSON 文件或 stdin 传入，不进入 argv、对话、报告或日志；不自行切换提供方或计费方式。

## 数据契约

以当前版本实际返回为准；缺失的可选字段表示未提供，不补造。读取结果和操作输入是不同结构，不把整个读取对象直接回写。

| 对象 | 字段与含义 |
| --- | --- |
| 制作选择 `selection` | `bookId`、`theme`；`artStyle` 使用目录中的 id；`artStylePrompt` 可覆盖本篇画风提示词，最多 3000 字，传 `null` 恢复默认，换预设时使用新预设的提示词；`narrativeDetail` 为 `brief\|balanced\|detailed`，表示详略而非固定幅数；`productionPrompt` 为制作要求，`acceptancePrompt` 为验收要求；`length` 默认 `auto`，固定数量范围查当前协议。`storyTitle` 是选中的源故事，`displayTitle` 是独立显示名，改显示名用 rename。 |
| 本地来源 `source` | `{edition,sectionId,firstUnit,lastUnit,continuations?}`；`edition` 是版本哈希，续段包含章节和起止单元。引用目录或候选返回的真实范围，不能按标题或摘要猜造。 |
| 故事快照 `session` | `id` 是版本 UUID；`selection`、`state`、`generationControl`、`intake?`、`revision?`、`superseded?`、`faults?`、`story`。`state` 为 `idle\|running\|failed\|completed`，`generationControl` 为 `active\|paused\|stopped`，两者分别检查。`stage` 是展示文案，逻辑判断使用结构化字段。 |
| 生产进度 | `generationProgress?` 含 `phase`、`frameCount`、`storyboardFrames?`、`reviewStatus?` 等；`productionState?` 为 `running\|queued\|paused`。正文为 null 时仍可能已有部分分镜，结合进度区分“未编排”和“编排中”；未知数量不当作 0。 |
| 选题 `intake` | `phase` 为 `discovering\|choosing\|preparing\|confirming\|confirmed`；`generation` 是动作的并发前提；`batches[].stories[]` 是已保存候选，`selected` 为 `{batch,index}`，两者从 0 开始；`draft` 是制作设置；`search.state/error` 表示提取状态。 |
| 故事正文 `story` | 编排未完成时可为 null；已有正文含 `title`、`pages[]`、`sourceText`、`original?`、`sourceReference`、`publication?`。每幅含 `caption`、`prompt`、`image`；空 image 表示缺图，非空地址仍可能不可读。`ready` 不是媒体完整性证明。书架 list 省略 original 并清空 sourceText，要查看原文需 get/source，不能据 list 判定原文丢失。 |
| 版本 | `stories current` 返回该家族当前快照；`revision` 包含 `parentId/rootId/number`。编辑前读取 `stories revisions` 返回的 `token`，输入为 `{token,changes}`；不根据时间或标题猜当前版本。 |
| 故障 | `faults[]` 含 `id`、`message`、`page`、`stage`、`state`、`retryAllowed`；恢复输入 `faultId` 取其 id。`run` 返回 `{reason,session}`，reason 表示本次停止原因。 |

## 业务规则

- 原文、候选、摘要、分镜、图片和审核历史以保存结果为依据。自由生成的内容用于分析或建议；正式故事的生成、审核和修订通过同一生产实现执行。宿主试验入口也使用同一制作 DAG、解析、版本保存和审片规则。
- 保存意图不调用模型，只有显式 `run` 推进生产，可能产生费用。用户只要求查看、整理、比较、预览或导出时，不运行生产。用户要求的候选、方案确认和生图前检查点必须保留；已有授权足够时继续，缺少影响结果的选择时再询问。
- 创建、选题动作、编辑、控制和恢复等支持 requestId 的操作，发出前保存 UUID 与原始输入。重放沿用同一 requestId 及原 generation/token/faultId，不能重新取当前值。跨步骤重新读取状态；新动作使用新 UUID。CONFLICT 时停止该项并重新读取，不通过换 requestId 自动重试原动作来掩盖冲突。
- search/choose/confirm/setup 携带读取时的 `intake.generation`。保存设置草稿、重新推荐或确认制作时，把同一次读取的 `intake.draftToken` 放入 JSON 的 `draftToken`。字段文字已经为空但读者明确留空时，提交空字符串和顶层 `requirementsEdited:{"acceptancePrompt":true}` 或 `{"productionPrompt":true}`。准备结果只更新未编辑字段。收到冲突时先读取最新草稿，由用户决定采用哪份。重放保留原操作编号、世代和指纹。编辑和重选会创建版本，后续使用操作返回的新 id 或 current 返回的 id；旧版不能继续制作；用旧版 ID 导出会读取书架最新版。
- 暂停保持暂停；获准继续时用 `stories resume <id>`，再 run。已保存的修订（`awaitingContinue`，显示为「已保存，等待继续」）不同：`stories resume` 不会解除，须用户授权后执行 `stories continue <新id> --request-id <UUID>`（同时解除等待与暂停），`run` 在此状态返回 `continue_required`，不会隐式继续。失败先检查 faults 和已保存依据，`retry/override` 输入针对当前 faultId；审核越过需要明确 override 意图，不能把越过说成审核通过。恢复丢图时，如果原文件已可读，`stories retry` 保存成功回执并复用原文件。同一请求编号可重放。暂时无法核对文件时，稍后用原请求编号重试。超时或中断后先读取保存状态，不循环重跑。
- 会话的 `lifecycle.replacementDraft` 标记是否有打开的替换草稿。`lifecycle.faults` 按种类、状态和必需／可选范围给出故障及其节点目标，目标的 `page` 从零开始。未配置模型时，如果当前故障有匹配的付费图片回执，仍可尝试读取原图。启动横图先核对各幅已保存的参考竖图和画面描述，文件恢复后可直接重新核对；不受竖图制作进度或暂停影响。run 只推进故事制作，横图从阅读器的横版插图步骤独立启动、暂停、恢复及重试。套图原模型不可用时，在对应版本的横图步骤选择「应用当前横图模型」；暂停中的套图仍需明确恢复。已付费的本版竖图与旧横图若有匹配回执，可在没有模型时重试以恢复本地原图。普通修订和竖图重绘不更改先前的横图套图，打印需要当前版本完整可读的横图套图，缺幅时拒绝导出并报告未就绪的幅号。可读的付费结果直接恢复。需处理的现有审片结论见 `lifecycle.reviewAttention`。
- 故障只属于发生核对或尝试的版本，新版不继承上一版的故障，上一版的故障和恢复请求留在上一版。新版中输入仍有效的产物照常复用。缺失、不可读或失效的产物（包括上一版确认丢失的图片和被内容拦截且输入未变的画幅）在 `stories continue` 后按普通工作重新生成，保存预估会列出继续后将重绘的画幅。同一家族已付费且仍可读、绘图输入相同的结果优先采用，不重复付费。新版自己出现故障后，`stories retry` 提交新版当前 `lifecycle.faults` 的故障编号；一次授权覆盖该故障列出的全部目标。
- `lifecycle.actions` 给出当前可用的制作控制、故障恢复与审片操作，目标操作带 `faultId`。提交仍以服务端的当前校验为准。`lifecycle.imageChecks` 用从 1 开始的幅号展示正在核对的图片和暂时等待读取的任务，确认丢图见 `lifecycle.faults`。等待审核的 `run --until reviewed` 使用和详情、书架相同的 `lifecycle.review`。
- 读者明确要求刷新已确认作品的准备建议时，先核对当前版 `lifecycle.actions` 是否提供 `reprepare`。完整分镜就绪前或竖版制作完成后可用 `stories reprepare ID --request-id UUID` 保存请求。沿用已确认的设置、分镜和成图；已暂停或停止的作品先获准恢复生成，再用 `run ID --until prepared` 执行。刷新期间看 `session.lifecycle.preparationRefresh`；若 `run` 返回 `blocked`，按当前准备故障号处理。
- 批量程序逐项记录目标 id、请求身份、结果和停止原因；遇到需要用户决定、冲突、暂停或故障时停止该项。其他独立项仅在原授权内继续；报告成功、失败、跳过和未处理项，不能把部分完成称为全部完成。

## 可用操作与停止条件

按任务和当前快照组合操作，不机械执行整条流程。具体参数、可编辑字段和输入示例查同版本 help；`api` 仅提供已有持久化/观察白名单，不是任意 HTTP 或推理入口。

| 目的 | 生产入口与判断 |
| --- | --- |
| 导入个人原文 | `books import <文件|URL>... --title <书名> --accept-rights [--encoding utf-8|gb18030|big5]` 只创建草稿；逐一检查 `books structure <草稿id>` 的章节起点，可用 `--input structure.json` 保存调整，再 `books confirm <草稿id>`。先 `books cards <书id> --estimate` 看模型调用与 token 估算，再运行 `books cards <书id>`；Ctrl-C 会安全暂停，续跑不会重复已完成章节，`--retry-failed` 只重试失败章。`books index <书id>` 用已配置的 Ollama 建向量索引；`books imported` 列表。`books reimport <书id> <文件|URL>... --accept-rights` 先创建并返回替换草稿；检查 `books structure <草稿id>`，再用 `books reimport <书id> --draft-id <草稿id> --input reviewed-structure.json` 提交你检查过的 `{chapters:[...]}` 结构。也可在来源命令中直接提供已检查的 `--input`。替换仅保留唯一未变章节的卡。`books remove <书id> --yes` 永久删除原文、卡片、向量和中间结果。无法自动判断 TXT/HTML 或网页编码时可传 `--encoding utf-8|gb18030|big5`。导入声明须填写真实来源与授权说明；无授权说明的故事不能用公开 ZIP 导出。 |
| 发现数据 | `catalog` 或 `books/themes/styles` 查目录，`books contents <bookId> --query <关键词>` 按关键词查章节和可用的故事段落；`books search <查询> [书名] --limit 5` 用标题、梗概和原文在独立索引里找故事候选，返回原文预览和出处，无需调用生成模型。用 `--brief` 只显示书名、索引中的故事标题、章节和段落，默认输出 JSON。当前书目以 `books` 的返回为准。检索内置故事卡时指定书名，可直接运行 `books search 种梨 聊斋志异 --brief`。在「设置 → 嵌入模型与故事卡索引」配置本机 Ollama 并逐书建立实时向量索引。旧离线索引用 `books index-import <书名> <SQLite 文件> --data-dir <数据目录>` 导入；当前版次可核验的故事卡用于文字检索，旧向量不使用。实验源码 worktree 中的 `node bin/shiqu.mjs books search` 可自动使用 `.data/dev-local` 下的索引，显式数据目录优先；`stories list/get/current` 查书库与当前版本；`stories source/prompts/review-history/revisions <id>` 查保存依据。`status` 查本地书库完整性、数量与运行元信息，不检测云端服务是否就绪；`init` 可显式建库，但普通书库操作已自动初始化。 |
| 配置 | `config get` 返回 settings、revision 和 keyPresent。按 help 用 `config set` 提交修改和读取到的 expectedRevision。Claude API 使用 `provider:"claude-api"`、`claudeApiModel` 和私有密钥输入。DeepSeek 使用 `provider:"deepseek"`、独立 API 密钥和可选的 `deepSeekTextModel`。本地文字使用 `provider:"local"`、`localModel`、`localModelBaseUrl`。文字专用服务可用 `imageProvider:null` 暂不绘图。`config reset` 清除保存的提供方设置和密钥，保留书库及网络设置。 |
| 新建或选题 | `stories create` 接收 selection 或 `{selection,intake:true}`，默认进入选题；`--no-intake` 或 `intake:false` 使用旧的直接制作入口。search 保存提取意图，choose 保存候选索引，confirm 保存制作确认，setup 保存其他选题动作。它们不执行生成。 |
| 执行生产 | `run <id> --until candidates\|prepared\|reviewed\|completed`（也可 `stories run <id>`）。candidates 后按用户目标选择或等待；prepared 后检查原文、摘要和方案并确认；reviewed 在已有通过的审核且画风转换完成后停止，已有图片保留，绘图任务等待继续制作；默认 completed。每次检查返回 reason 和 session。已完成且没有待刷新的故事直接返回 completed，无需配置模型。待绘图的已审核故事使用保存的绘图服务；准备与审片等文字工作使用派发时的全局文字设置。 |
| 解释停止原因 | `choice` 需选题。`already_prepared` 或 `already_selected` 表示已越过相应边界，改用下一步。`continue_required` 表示新版已保存并在等待读者授权继续，获准后用 `stories continue <新id>`。`paused` 保持暂停。`blocked` 检查故障或需读者处理的审片问题，例如手改冲突、修订额度用尽或无法判断的验收要求。`superseded` 查当前版本。 |
| 修改与控制 | `stories edit` 使用 token/changes 保存制作修改。有效改动创建新版，规范化后等价的提交返回原 id，保留当前控制、任务和进度。支持修改 productionPrompt、acceptancePrompt、artStyle、artStylePrompt、narrativeDetail、length、plan、storySummary。减幅时在 plan 之外提供 removedFrames。暂停审核时可修改 reviewNotes，或用 redrawPages 仅换图。改制作要求时，run 会用已核原文按当前改编范围更新梗概和分镜。沿用制作确认阶段已核对且适用当前范围的梗概。新版需要重做工作时停在「已保存，等待继续」，须 `stories continue <新id>`（授权当前修订，同时解除等待与暂停）后再 run。新版继续时补齐失效或缺失产物；原版本保留自己的故障。可通过修订预览的 `redrawPages` 与 `lostImagePages` 读取新幅号；`paused:true` 仍可传入，但不再必要，`stories resume` 只解除读者暂停、不解除等待。CLI 仍只在 run 时生成。生命周期输出的 `lifecycle.control` 记录读者控制，`lifecycle.continuation` 单独记录修订等待；等待时旧字段 `generationControl` 可仍返回 paused。rename 仅改显示名。pause/resume/stop 控制制作。恢复删除后保持停止，须读者明确授权恢复生成。文字使用派发时的全局设置，服务不可用时按服务级状态显示。图片快照服务不可用时，恢复原图片服务或应用当前模型设置可恢复绘图。retry/override 输入 `{faultId}`。「仍然绘图」用 `stories override`，faultId 取当前 `reviewOverride.faultId`。其中 needsEnding 为 true 时提交 `ending:"default"` 采用当前展示值，或提交 `ending:{"title":"标题","reflection":"结语"}`。审片阻断或审核失败且稿件齐备时可用，保持当前暂停、停止或修订等待。自动修订额度用尽后，读者明确要求继续时，用 retry 提交当前审片故障号和新请求编号；重放原编号不会重复授予额度。 |
| 替换选题或扩展原文 | 已选故事在制作确认前后都可用 `stories reselect <当前id>` 保存重选草稿。用 setup 的 `conditions` 更换书籍和主题后运行 `run <草稿id> --until candidates`，或直接保存已核对的原文选段。用 `stories replace <当前id> <草稿id>` 和输入 `{batch,index,generation}` 提交为当前版本，`generation` 取自最新的草稿 `intake.generation`。`stories cancel-reselection <当前id> <草稿id>` 取消草稿。 |
| 书架整理 | `stories delete <id>` 可恢复地隐藏，`stories restore <id>` 撤销删除。删除书架当前版本会暂停此作品各版本尚未完成的横图任务。恢复上架后，在对应套图上明确恢复才会继续出图；`api GET reader/deletions` 列出已删除记录。`stories favorite <id>` 输入 `{saved:true\|false}`，不生图。 |
| 本书参考图 | `stories reference <id>` 输入 `{page,starred:true}`；page 从 0 开始，每本书保留一个参考图，供之后派发的各幅绘图使用。无星标时，后续画幅使用本篇首幅。换画风、指定首幅原图或用新首幅重绘全篇时，后续幅使用本篇首幅。取消用 `{page,starred:false,token}`，token 沿用设置星标时返回的 reference.token；缺少该 token 时说明缺失，不猜造。它与故事收藏不同，也不同于 redrawPages 的从 1 开始页码。 |
| 仅换图 | `stories edit` 输入 `changes:{redrawPages:[1,3]}`，页码从 1 开始、不得重复；仅用于已完成且有有效审核记录、全部原图可读的当前版本。保留文字、审核及未选图片。选中全篇时，其余画幅等新首幅完成后按它重绘。单独提交换图，缺图先按故障恢复流程处理。 |
| 跨库复制 | `stories copy <来源故事id> --from-data-dir <来源书库> --data-dir <目标书库>` 默认仅复制已通过且未越过审核的文本与审核记录，新故事初始暂停。显式 `--draft` 或输入 `draft:true` 可复制尚未通过审核、但已有完整原文、分镜与审核检查点的文本；保留原审核状态、不复制图片，也不允许再用 copy-images 补图。`stories copy-images <目标故事id>` 用同一对书库及输入 `{sourceId:"来源故事id"}` 给普通文本副本补充图片，不创建另一个故事。`copy` 也支持显式 `--copy-images` / `--no-copy-images` 或输入 `copyImages`；仅在用户已决定时使用。换画风时不能复制旧图片。 |
| 署名与转载 | 默认值通过 `api GET/POST reader/publication-defaults` 读取/保存；单篇通过 `stories get <id>` 读取 story.publication，再 `api POST reader/sessions/<id>/publication` 保存。输入均为 `{publication:<完整署名对象>,expected:<原对象或null>}`，保留未修改字段，expected 必须沿用原始读取结果；修改全局默认与单篇设置是不同操作。 |
| 预览与交付 | preview 输出独立离线 HTML；export 支持 zip/pdf/png/json/md，使用共享序列化、图片编码、水印和元数据规则。自主程序可组织导出清单，不能自己重建作品包。 |
| 维护 | backup 创建完整私有快照，verify-backup 验证；restore 仅恢复到新的 data-dir，不覆盖原库或自动切换默认位置。等待同目录正在运行的校验或恢复结束再重试；0.17.0 打开格式 1、2、3 时先创建并校验整库备份，再直接迁移到格式 4。回退须使用升级前的备份及配套旧应用，恢复到另一目录。diagnostics 输出脱敏诊断；它与私有完整备份用途不同。 |

暂停审核后，先用 `stories revisions ID` 取得 token，再用 `stories edit ID --input review.json` 提交 `{"token":"当前 token","changes":{"reviewNotes":"请复核第 4 幅的人物选择及其后果。"}}`。意见最多 1200 字，传空字符串可清除。仅修改审核意见时，新版保留已保存的分镜和审核修订记录，运行新版后按意见复核。用 `help --json` 查看 `inputs.reviewNotes`。

删除或合并分镜时，`stories edit ID --input storyboard.json` 的 `changes` 包含修改后的完整 `plan` 和 `removedFrames`，例如 `[3,5]` 指原稿第 3、5 幅。按原稿顺序保留至少一幅，合并后的旁白与画面提示词写入保留幅。运行新版时按编辑后的幅数审核。可同时或单独提交 `storySummary`（最多 1200 字），只更新梗概时沿用审核。用 `help --json` 查看 `inputs.storyboardEdit`。阅读器的「重新生成故事梗概」可从当前分镜生成梗概草稿。

## 制片流程控制

选择 Claude API、DeepSeek 或 OpenAI 兼容服务而未配置图片时，用 `run ID --until reviewed` 完成文字校验。补图时先保存图片服务，通过故事绘图步骤应用当前设置，再明确授权继续。首次在 v2 保存这些选项会备份共享设置并升到 v3；恢复旧版请使用升级前备份。Claude API 使用 Console 组织的赠额或余额。向用户收集密钥应使用拾趣本机设置页或私有标准输入。 CLI 受支持平台在未保存提供方时使用 Codex 订阅，要求用户以 ChatGPT 登录。已保存的服务和关闭生成优先。配置 OpenAI 兼容文字时用 `provider:"local"`、`localModel` 与 `localModelBaseUrl`。远程使用 HTTPS，可将可选密钥单独作为 `key:{provider:"local",value:"…"}` 通过私有输入保存。向用户说明后续文字任务将把故事正文和提示词发往该地址。

本技能负责决定下一阶段，CLI 负责执行明确动作。根据用户目标和已保存状态推进；用户指定的选题、原文、方案、文本或生图前检查点，必须先报告结果并取得所需选择，再运行后续命令。文本与图片是分别可交付的结果，文本完成不代表已获准处理图片。

### 给现有故事扩展或更换原文

用户要在已有故事中补前因或后续时，先用 `stories current <id>` 确认目标，核对同一版次的原文范围，再沿用该故事的版本家族。

1. 已选择故事后，用 `stories reselect <当前id> --request-id <UUID>` 建草稿，读取草稿的 `intake.generation`。如果此时在别处确认了制作，重新打开选题草稿再提交。
2. 用 `stories setup <草稿id> --input <私有JSON文件>` 提交 `{requestId,generation,action:"conditions",conditions:{bookId,theme,source,sourceCard:{title,description},productionPrompt}}`。沿用当前书名和主题，`source` 可以包含有出处的 `continuations`。`sourceCard` 用已核原文的标题和简介；目录已收录该完整范围时可以省略。字段示例见 `help --json` 的 `inputs.reselectSource`。
3. 核对保存的来源与候选，然后用 `stories replace <当前id> <草稿id> --request-id <UUID>` 提交 `{batch,index,generation}`。`batch` 和 `index` 取自已选原文的 `intake.selected`，`generation` 取自最新的草稿 `intake.generation`。提交前书架仍显示原版。提交后用 `stories current` 核对新 id，原版保留为历史。若范围与当前版本完全相同，提交返回原版本；只改制作设置用 `stories edit`。
4. 在新 id 上按授权运行到 `prepared`，核对摘要，确认制作设置，再按授权完成审核和绘图。用户指定的画风等设置沿用到确认。原文入口只适用于仍可从本地书库核对的选段。

- `themes` 列出当前 15 个预设。要按内置定义查故事卡，可把 `{"bookId":"liaozhai","theme":"复仇始末","discovery":{"mode":"auto","themeInput":"preset","vectorFirst":true}}` 交给 `stories create`，再运行 `run ID --until candidates`。启用且可用的向量索引按整条定义召回；否则配置的模型逐批按完整定义核对标题和梗概。自由输入用 `themeInput:"custom"` 或省略该字段，即使同名也按输入原句查找。
- 不指定 `vectorFirst` 时，原文选题沿用已有的候选核对与顺序阅读流程。以返回的故事与出处为准。
- 对「其他」书籍用 `bookId:"other"` 和 `customBook` 指定书名或公开原文链接。按章节在 `discovery:{mode:"auto",chapter:"卷316 包拯"}` 指定章卷与可选小节，`theme` 可写「原典故事」。按情节在 `theme` 写线索，再在 `discovery` 设置 `mode:"auto",plot:true,themeInput:"custom"`。公开网页或 TXT 用 `readLink:true` 读取正文，章节条件照常适用。通过 `run ID --until candidates` 查看已核来源后再选题。
- 直接使用一张已选故事卡时，传同版 `source`，也可带 `sourceCard: {title, description}`。需要把多段所选原文整理成一个故事时，在 intake 模式传 `discovery: {mode: "auto", combine: true}` 和 2–24 个同版 `discoverySources`。两种入口都在创建时保存所选原文。运行时由制作 DAG 采用已保存的原文，在准备阶段一次生成标题、梗概、预估画幅和建议画风，再进入制作确认。
- 主题复核候选可带 `matchScore`（0 到 100）。旧回执和按标题提取的候选可能没有这个字段。若回执包含 `intake.indexedCandidates`，其中带 `choice` 的条目在待核对、符合、不符合三种状态下都可选。将 `choice.batch` 和 `choice.index` 原样传给 `stories choose` 或替换命令。
- 在源码工作树维护离线故事卡时，《聊斋志异》《世说新语》《战国策》《子不语》《太平广记》及三言二拍沿用原文篇目边界。三言二拍按卷生成主故事摘要。《山海经》《浮生六记》切分后只给可独立成篇的叙事制卡。用 `scripts/experiment-soushen-search.mjs` 生成并核对卡片，确认版次和出处后更新 `data/library/story-cards/`。正式语义检索使用相符的预制向量或应用按书自建的向量。实验索引用于导入可核验的卡片元数据。
- 语义切分可通过 `build --raw --boundary-model gpt-6-luna` 使用 Codex 订阅。同一索引的各卷须沿用切分模型。该参数只控制故事边界，摘要模型由 `cards --model` 指定。
- 制作时按需要使用 `run --until candidates|prepared|reviewed|completed`，核对实际返回的 `reason/session` 后再选下一步。审核通过、生图尚未开始时可预览文本并处理反馈；不要为检查文本而直接运行到 `completed`。用户已经明确授权的阶段可以继续，不重复询问；未授权的生图、恢复或越过审核不自动执行。
- 选复古连环画（`vintage-comic`）或白描连环画（`baimiao`）时，分镜逐幅判断是否需要散点透视。例如用同一条山路串起山顶旗号、半山守军和坡下敌军。特写、局部动作和不依赖场地的对白采用稳定视点。用 `run --until reviewed` 检查文字分镜时，可核对适用画幅是否交代了各处视点和连接关系。
- 全篇审片会核对人名和称呼。姓名、字、号或别名切换容易误导时，定位到受影响的画幅，统一旁白或简短交代同一人的不同称呼。保留有叙事作用的对白称呼和身份揭示。
- 复制故事时，先调用不含图片的 `stories copy`，记录来源书库、来源 id、目标书库、返回的目标 id，以及原创建 requestId 和输入。核对目标文本与审核记录后，先向用户说明“文本已复制”，再在对话中询问是否复制来源已有图片；展示已有图片数/总幅数，不能用图片生成代替图片复制。
- 用户同意复制图片后，调用 `stories copy-images <目标id> --from-data-dir <来源书库> --data-dir <目标书库>`，输入 `{sourceId:"来源id"}`。这是给同一文本副本补图的独立动作，不修改原创建请求、不重新复制文本。用户拒绝或尚未回答时，保留文本并等待；用户此前已明确要求连图片一起复制时，沿用该授权，无需再问。
- 更换画风或来源没有图片时，说明不能沿用旧图或没有可复制图片。若用户想制作新图，先确认画风和制作范围，再通过目标故事的恢复与 `run` 生产流程执行。复制文本和图片均不重新审核、不调用模型；图片复制失败保留文本，沿用相同目标 id 与来源输入重试，遇到输入冲突时停止并重新核对。
- 用户明确要求复制未审核文本时使用 `copy --draft`，不要伪造 passed 或改用普通复制。该模式停在暂停的文本副本，不进入上述已有图片复制步骤；获准继续制作后，resume/run 会按保存的检查点继续审核，再生成图片。

### 仅重绘选定图片

用户要求重新画已有图片、同时保留文本与画风时，先读 `stories current <id>` 和该当前 id 的 `stories revisions`，核对页码与现有状态。通过 `stories edit <当前id> --request-id <UUID> --input <私有JSON文件>` 提交：

```json
{"token":"读取到的修订token","changes":{"redrawPages":[1,3]}}
```

- 可在同一个 `changes` 里加入 `"redrawNotes":{"3":"调暗背景光线，保留主体的位置。"}`。键为本次选中的幅号，每条最多 500 字。说明仅用于本次绘图，重试沿用，已保存的分镜提示词保留。
- 编辑只保存新版并停在「已保存，等待继续」，不生图；输入不再需要 `paused:true`。记录返回的 id；等价设置返回原 id，继续制作状态保持原样。已获用户授权继续时，对新 id 执行 `stories continue`，再 `run <新id> --until completed`；仅保存草稿的任务停在 edit，不能把 run 当作隐式继续（run 返回 `continue_required`）。若这次修改不需要重做任何工作，新版保持原状态，无需 continue。
- 仅生成选中的图片，不重新编排或审核；即使第 1 幅被选中，其余未选图片仍保留。原版本保留；后续预览、检查与导出使用新 id。
- 完成后重读新版本，核对实际停止原因和全部画幅。重放使用原 requestId、token 和页码；发生冲突、暂停或故障时按既有停止规则处理，不另建重复新版。

### 换画风并指定首幅图

合并或拆分叙事画幅可提交 `changes.structureEdits`，每条是 `{from,to,scenes:[{caption}]}`。范围对应原稿，从 1 开始且包含两端。用 `stories revisions` 获取 token，再调用 `api POST reader/sessions/<id>/revisions/preview` 查看 `droppedRedrawNotePages` 与 `lostHandEdits`（原幅号和手改文字）。如有损失，读者确认后才把 `changes.confirmHandEditLoss` 设为 `true`，用同一 token 执行 `stories edit`。取消时不提交。手改默认保留，清空字段可在继续时重新生成。换画风自动转换手改画面描述，保留手改标记。

对已完成且审核通过的故事，仅替换首幅时，同一命令传入 `{"token":"当前修订token","changes":{"redrawPages":[1]}}`。如需按新首幅重绘其余画幅，将所有幅号写入 `redrawPages`，新版保存后再继续制作。首幅图片直接采用上传文件。

对已完成且审核通过的故事，使用 `stories edit <当前id> --request-id <UUID> --input <私有JSON文件> --cover <本地图片>`，输入 `{"token":"当前修订token","changes":{"artStyle":"watercolor"}}`。新版立即显示原样保存的首幅图，文件限 PNG、JPEG 或 WebP，最大 12 MiB，宽高各不超过 4096 像素。沿用原文、分镜内容和审核记录，绘图前由文字模型把旧画风的表现手法改写为新版提示词。用户授权后，对返回的新 id 执行 `stories continue`，再 `run <新id> --until completed`。指定首幅时，只用它作参考绘制其余画幅。已指定首幅且等待继续时，再次修订沿用同一画风会保留首幅。更换画风（含自定义画风说明）且未重新指定首幅时，先按新画风绘制首幅，再以它为参考画其余画幅。完成后检查首幅和全部生成图。


## 宿主生成（试验）

宿主可自行搜寻并选定可使用的网络文本，也可先写完整的原创底稿。用 `stories create --input <私有JSON文件> --request-id <UUID> --data-dir <目标书库>` 直接建一篇暂停的新作品。输入 `{"original":{"kind":"original","title":"标题","text":"完整正文","author":"原作者"}}`，作者可省略。网络文本改用 `kind:"web"`，附 HTTP(S) `url` 和 `license` 使用依据。可加 `settings` 指定主题或制作偏好。正文最多 12,000 个 UTF-16 单元，原样随作品保存。拾趣使用提交的正文，不下载网页。通过 `stories source ID` 核对底稿与出处，确认制作保留当时的暂停或停止状态。更换底稿时新建故事。

1. 用户授权宿主处理本阶段后，使用已保存的独立底稿或已有选题入口选定可离线核对的原文。先读 `stories current` 与 `lifecycle.control`。故事进行中时用 `stories pause`，确认回执仍指向同一当前版且控制为暂停；已暂停或停止时沿用原状态。已保存等待继续的修订用 `stories continue <新id> --paused`，在同一操作中授权新版并保持暂停。CLI 保持单独使用时不满足宿主入口的条件。
2. `stories work ID` 先保存无需模型的步骤并采用已有结果，再返回可提交的步骤。每项包含 `id`、`hash`、`call`、内置 `instructions`、`input`、文字输出 `schema` 或绘图 `referenceFiles`。参考文件位于私有书库，只允许读取。需要转换或裁切时，先复制到书库外的私有临时目录，再操作副本。查询 `api GET reader/sessions/ID/host-work` 只读。
3. 保留内置提示词及 JSON 结构。在没有起草上下文的新会话中执行审片，提交审片报告 JSON。由拾趣判定通过、要求修订或等待读者处理。使用 `stories submit ID --work STEP_ID --hash HASH --model MODEL --request-id UUID --input result.json` 交回结果。绘图使用 `--image FILE`，引用当前步骤给出的图片。竖图接受接近 9∶16 的 PNG、JPEG 或 WebP，横图为 3∶2。每项都使用新的操作 UUID；相同提交重放时沿用原编号。
4. 暂停失败时重新读取当前版本与 `lifecycle`，暂停或停止未生效就结束本次宿主写入。故事已完成时说明完成；版本已换时报告新版本；服务暂不可用时保留停点并说明原因。已有调用在途时等待受影响步骤收尾；已有授权的队列重试留给读者处理。遇到丢图时在阅读器核对，再为列出的恢复步骤提交图片。
5. 每次提交后重新读取工作和正式详情。宿主在完成、部分完成、失败或取消时都保留当前控制。完成时说明结果；尚有工作且用户希望交回队列时，提示在阅读器点「恢复生成」或在 CLI 执行 `stories resume` 后显式 `stories run`。恢复必须由用户明确授权。修订若仍待继续，先核对并授权当前修订。
6. 横图使用 `api GET reader/sessions/ID/landscape` 取令牌。用 `api POST reader/sessions/ID/landscape --input landscape.json` 提交 `{"startToken":"…","drawBy":"host","artStyle":"watercolor"}`。替换一幅时，从 `api GET reader/sessions/ID/landscape/sets` 取套图 ID，提交 `{"startToken":"…","drawBy":"host","refresh":{"setId":"…","page":5}}`。再用 `stories work` 和 `stories submit --image` 提交。替换完成前原套图可继续打印。

## 验收与交付

- 整理报告：说明使用的书库、筛选范围与当前版本；缺图数量来自实际 pages，尚无分镜时报告“未编排”，部分分镜报告“编排中”，不当作 0 幅完成。分析字段不全时补读 get/current/source，仍缺失则标注未知。
- 制作完成：重新读取当前版本，核对状态、审核/故障与所有预期画幅。ZIP/PDF/PNG 按当前版本已保存的画幅导出，每幅都须有图，还必须由现有导出入口验证图片全部可读；不因有 image 地址就宣称可完整导出。预览和 JSON/Markdown 可以交付已有完整分镜的中间稿，明确未完成部分；preview 和所有 export 格式都只读书架最新版本；传入历史版本 ID 也会解析到最新版，导出不会启动、恢复或重试制作。导出不创建修订。横版和 Letter PDF 按当前页序使用最近一套与当前画幅及参考竖图匹配、全部可读的横图；本版没有可用整套横图时拒绝导出，并报告已就绪的数量和未就绪的幅号。来源横图的绘制、暂停或重试不影响补复制竖图。
- 公开 ZIP 默认只含 `故事.json`、`分镜.md`、`署名与转载.txt` 和 `图片/` 下编号 WebP。保留已保存原文、来源、作者与 AI 披露；不包含内部提示词，只有用户明确需要内部记录时使用 `--include-prompts`。
- 使用用户署名；未提供时说明，只有明确选择不署名才用 `--allow-unsigned`。不伪造作者、不跳过缺图、不改用旧版。产物放在私有书库和应用静态目录之外；普通导出写新路径，不覆盖已有文件。项目若有专用导出约定，沿用其生产导出脚本。
- 交付实际文件路径和已核实结果；报告未完成项及原因，不承诺尚未验证的生成或媒体完整性。临时程序和私有输入保存在临时目录，清理本次临时输入；保留用户要求的报告和作品。导出、整理或备份不代表授权 Git 提交、推送或发布；不把私有备份存到公开作品目录。

## 版本检查与更新

普通 NPX 服务及桌面「启动服务」成功后会尝试安装随包的用户级技能到 `~/.agents/skills/shiqu`。启动只使用随包内容，不查询 npm 或下载新包；已有副本仅按原 auto-update 同意更新，不覆盖修改、未知来源或较新副本。尊重 Codex 宿主停用和已启用插件，不修改宿主配置；失败不阻止服务。帮助、配置、维护、独立子命令、开发服务和桌面测试/升级不隐式安装。

`skill auto-install [on|off]` 查询/保存启动安装偏好；`SHIQU_SKILL_AUTO_INSTALL=off` 仅跳过本次启动。它们不删除技能、不改变 auto-update 同意，也不要求停服。插件包由宿主管理更新，不在插件缓存执行独立技能安装或更新。

- 每次启用技能，用上述入口执行 `skill check`。它自动发现当前项目祖先目录（截至 Git 根）或全局安装；确认返回的 path 是本次加载的技能。返回 `not_installed` 时，说明未发现安装副本，沿用已读取的正文和当前入口，不为原任务隐式安装技能。若同名副本并存而发现结果不匹配，明确指定 `--scope project|global` 和安装根目录，不更新其他副本。查询缓存 24 小时，用户要求立即检查时加 `--refresh`。离线、旧 CLI 不支持检查或检查失败时简短说明，沿用可用版本继续原任务，不循环重试。
- 默认只报告新版。仅用户明确要求开启/关闭自动更新时，执行 `skill check --auto-update on|off`（必要时指定范围）；不要从一次故事任务推断自动更新授权。
- 桌面技能跟随桌面应用更新。开启自动更新时，新版桌面启动服务后同步指引及运行时记录。用户要求单次更新或修复时，从当前桌面应用资源目录用内置 Node 和 `runtime/dist/server/agent-cli.js` 执行 `skill update --scope global`，沿用项目安装时改用 `--scope project` 并在项目根目录运行。有效记录已指向当前桌面时，可直接复用其中的参数数组。命令重建缺失记录或刷新受管记录，保留自动更新偏好与修改过的文件，且无需 npm 或停止服务。报告注册表发现的新版；桌面技能更新使用桌面包。
- 通过发布包安装、无版本锁且 `autoUpdateReady` 为 true 时，以返回的 updateCwd 为工作目录执行 updateCommand 参数数组；它固定 npm 正式发布版本并带 `--automatic`，更新时会再次检查偏好。本地修改或未知来源副本不自动覆盖。用户明确要求单次更新但未开启自动更新时，也可执行返回的 updateCommand。
- 更新成功后重新读取返回 path 的技能；有有效桌面运行时记录时继续使用同版本绝对命令，其余默认用 `npx --yes @apprun/shiqu@<version> help --json` 核对返回 version 对应的 CLI，后续任务沿用该固定版本。未更新且无用户/项目版本锁、非桌面/源码入口时，已管理副本使用 `npx --yes @apprun/shiqu@<installedVersion>`，不随 latest 漂移；未获知安装版本时先通过 help/skill check 核对版本，再执行书库任务。用户明确指定其他启动器时保留启动器并固定相同版本；自定义副本或源码入口沿用用户选择并核对兼容性。更新失败保留现状，不手工覆盖或删除状态以绕过保护。
- `skill update --scope project|global` 只安装正在运行的 CLI 包自带技能，不自行寻找最新包。安装记录缺失时，仅与运行包正文完全相同的旧副本可用该版本 `skill install` 建立记录；不同内容需人工比较合并。检查/更新不操作书库或生成配置。

首次制作或重新编排按每批最多 20 幅合并生成文字分镜。定长 10 幅直接制作到绘图前为 4 次文字调用，选题已准备后为 3 次；有审片修订时会增加调用。
