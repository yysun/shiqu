# 宿主代理生成文字与图片

需求：[req-host-generation.md](../../../../reqs/2026/11/28/req-host-generation.md)。故事基线：`6c68b53b0c39116f3e1f891eb6c7e7399b11f9b5`。

## 独立底稿

此前已用临时库证明导入单篇 TXT 能取得第一项宿主准备提示词。用户确认可以由宿主自行查找或创作底稿。直接创建作品沿用 `stories create`，接受 `original` 和可选 `settings`，通过可信 CLI 进入现有创建、准备与版本链路。正文保留原样，非空且最多 12,000 个 UTF-16 单元，标题单行最多 100，作者最多 100，出处和授权依据各最多 1,000，沿用 32,768 单元的请求上限。网络来源使用无账号密码的绝对 HTTP(S) 出处及授权依据，原创没有外部网址。

沿用作品原文对象的标题、正文、链接，新增可选底稿标记保存种类、作者与授权依据；保留现有导出结构，正文、出处标题和 URL 走原字段，原作者与授权说明走现有原文来源披露，与作品署名分开。每个作品家族使用自己的来源标识，避免标题恰好匹配内置书名而错认原文，也避免其他底稿的星标参考图进入本篇。无需新表、迁移或书目记录。

新建与暂停在同一次写入中完成。创建指纹包含正式底稿及来源字段，与内部时间戳、准备后摘要无关。准备、确认、审片与导出沿用正式实现。确认保持该作品当前制作控制，主动恢复后仍可走现有队列。旧故事的创建、回执和确认行为沿用原规则。

共享选题授权守卫阻止清除底稿的 `conditions`、`search`、`more` 和 `choose`，也拒绝在同一作品家族打开重选，保留制作草稿、准备建议、确认及普通制作编辑。底稿只在新建时提供。已有跨库复制保持产物有效，独立副本使用自己的参考图范围。隔离测试验证后台服务开启时无隐式派发，尝试重选后原文不变，确认后重放创建不回退，正式导出的署名披露与保存的事实一致。

## 宿主结果怎样进入 DAG

制作结果现在只有一条写入路径：`DagProduction.run(job)`（`server/dag-production.ts:440-512`）。它分三段：

1. **免费复用**：`revisionDrawingReceipt`、`familyTextReceipt`、`reusableTextProducts` 先找作品家族中输入相同的结果（:451-462）。
2. **生成**：没有可复用结果时调用 `executeWork()`，保存付费回执（:463-480）。
3. **保存**：最多 5 次的比较交换循环，执行 `apply()`，再 `save()`（:481-511）。`save()` 把修订额度上下文交给 `writeStoryProducts`，由它记录 `repair-applied` 事件（`server/production-products.ts:80-96`）。

宿主入口与队列共用第 1、3 段，只把第 2 段换成宿主：

```mermaid
flowchart LR
  F["refresh：settle()、免调用步骤<br/>与免费复用（与队列共用）"] --> W["列出仍需生成的步骤<br/>排除在途任务覆盖的实例"]
  W --> C["记录式传输<br/>取得内置提示词、schema、载荷"]
  C --> H["宿主生成"]
  H --> R["重放式传输<br/>原样返回宿主结果"]
  R --> P["同一生成器方法<br/>解析与校验"]
  P --> A["commit()：apply() + save()<br/>始终带修订额度上下文"]
  A --> D["删除覆盖同一实例的排队任务<br/>再次 refresh"]
```

- **共用函数。** 从 `run()` 提出两个函数，队列与宿主都用：`resolveFree(row,story,item)` 返回可免费采用的结果（含家族图片别名），`commit(row,item,generated,{usage,job?})` 执行保存循环与家族图片、产物记录。`commit()` 始终给 `writeStoryProducts` 传修订额度上下文：有任务时传任务，宿主写入传 `{now}`。这样宿主修订同样消耗 20 次额度，`reviewBlock` 编号与产物签名都与队列一致。
- **refresh。** 未初始化的 CLI 故事先复用 `initialize()` 的建稿逻辑，保留已选原文、确认阶段与准备世代。初始化和免调用保存也使用宿主事务守卫。候选查找仍由现有流程负责。 `stories work` 对应 `POST sessions/<id>/host-work/refresh`。它先做队列不调用模型就会做的事：保存 `settle()` 的结果，对每个步骤运行 `resolveFree()` 并 `commit()`，再完成不经传输的步骤（本地原文核对、无需画风建议时的 `prepareArt`）。探针采用本地原文，宿主传输没有远程原文回退。之后才列出仍需生成的步骤。`GET sessions/<id>/host-work` 只读，不写媒体，也不保存。书籍星标参考沿用只读解析的原媒体键，同时保留队列所用的参考 URL 来计算绘图输入。
- **记录式传输。** 文字步骤只需要 `textCall`（`executeWork` 经 `dagGenerator(generator.textCall)`，`server/dag-executor.ts:51-56`）；`prepareSuggestions` 和画风建议另用 `recommend` 与 `recommendArt`。从 `server/generation.ts` 提出订阅提供方共用的这三段，参数为传输，Codex、Claude 和宿主都用，外层照常套 `withLocalBooks`（`server/local-generation.ts:61-99`）以保留原文核对与出处检查。记录点在 `formatSystemPrompt()` 之后，与 Codex 实际收到的提示词一致。请求哈希覆盖提示词、载荷、schema 和参考图键。
- **图片。** 宿主图片不经提供方的 `image()`。宿主入口直接用现有的 `mediaType`、`imageDimensions`、`readerImageAsset` 和媒体保存写入图片，核对时使用 `readableImage` 和 `readableLandscapeImage` 实际解码，再经 `commit()` 记录。竖图比例目前没有核对，宿主入口新增「接近 9∶16」核对，容差 3%。现有横图核对的 1% 会拒绝 1024×1792、768×1344 这类常见竖图尺寸（4∶7，约差 1.6%）。
- **在途任务。** 暂停后，已领取的任务仍会收尾。列表排除运行中或已有恢复授权的任务覆盖的实例，也保留队列对相同硬输入画幅的去重。普通排队任务无租约，在故事暂停时不能领取，宿主保存后在同一事务删除覆盖同一实例的排队任务。已返回且硬输入仍匹配的队列回执优先采用，包括星标变化后请求 ID 已不同的可用成图。保存事务同时核对当前可见版本、暂停或停止、文档与选择、故障、书籍星标绑定和受影响的在途实例，再写入产物、回执和复用事件。这样即使恢复制作或建立新版本没有改动原文档，旧结果也不会落库。宿主写入前核对步骤仍在当前 `work()` 中，这项守卫只用于宿主。
- **派发门槛。** 宿主入口只接受读者已暂停或已停止的故事。CLI 保持不算：它只阻止领取，控制为进行时 `schedule()` 仍会建立排队任务，阅读器中的读者写入也会解除它。`POST host-work` 与 refresh 经 `saveStory` 执行，与其他 CLI 写入相同。
- **修订等待（用户选定方案 a）。** `run()` 在 `dag.continuation` 存在时放弃结果。现有 CLI `stories continue` 清除等待并把控制设为进行，同时留下 CLI 保持（`lib/reader-api.ts:520-525`，`server/reader-production.ts:404-408`）。保持只阻止领取和发送，`schedule()` 仍可建立排队任务；阅读器中的继续或恢复会解除 CLI 保持。宿主入口要求另有持久的暂停或停止。因此新增 `stories continue <id> --paused`：在同一事务中清除修订等待，并把控制设为暂停。这是一项新的生命周期效果，写入 `.docs/story-production-lifecycle.md` 的「继续制作」一行；回执指纹与普通 `continue` 区分。宿主随后在暂停状态下完成工作；`commit()` 对修订等待的判断与队列相同。未采用的方案 (b) 沿用 CLI 保持、不加选项，但读者在阅读器里的任何操作都会解除保持并立即派发。
- **重放。** 每次提交带操作编号，回执存 `reader_commands`。同一编号和相同输入返回原结果，编号与不同输入冲突时拒绝。图片内容摘要参与回执指纹，新图写入不可变媒体键，两个并发提交无法先于回执冲突核对覆盖同一文件。不改书库格式。
- **回执事件。** 合批编排结果在后续修订中只经 `paid-result` 事件复用（`familyTextReceipt`，`server/dag-production.ts:410-421`；`reusableTextProducts` 对编排只复用提纲与人物）。为让宿主结果与队列结果的复用相同，宿主写入在同一事务中追加一条同形的 `paid-result` 事件，尝试编号为 `host:<操作编号>`，模型为 `host:<声明>`。宿主写入不建立任务行，也不写领取、发送等其他尝试事件；生命周期只从尝试事件读修订额度，已由上面的上下文覆盖。
- **丢失的宿主图片。** 选择已有的待处理图片丢失目标，生成新的对应画幅。竖图恢复在宿主写入事务中清除原丢图故障并记录新成图，沿用原图故障的核对与恢复逻辑；横图只替换缺失幅的结果，保留其它完成回执。供队列使用的重试守卫保持现行行为。
- **等待图片。** `resolveFree()` 中的图片复用在兄弟画幅绘制中或文件暂时不可读时会抛出 `JobYield('image-availability')`。refresh 把它转为该步骤的等待原因「图片正在核对，稍后重试」，不列为宿主步骤，也不返回 500。

**横图。** 横图的进度和回执保存在 `production_jobs` 行里，单幅更新已经把沿用的画幅直接写成 `succeeded` 行，不派发（`server/landscape-print.ts` 的 `command`）。宿主套图沿用这种做法：

- 发起与单幅替换各是 `POST sessions/<id>/landscape` 的独立严格选项 `drawBy:'host'`。宿主发起跳过 `requireWorkService('image')` 和模型快照。CLI 读取时提供宿主发起令牌，保留版本、套图与参考竖图核对，即使未设置队列图片服务仍可发起。宿主发起不插入待绘任务，单幅替换的目标幅也不插入。其余命令（控制、重试、应用模型、删除套图）对 CLI 仍然拒绝。
- 宿主套图的画风和 `drawBy:'host'` 记在文档中该套图的条目上，因为没有待绘任务行可以存它。这是文档 JSON 的可选字段，旧版本读取时忽略，不是单向变更。
- 宿主每提交一幅，写入一条已完成的横图行。载荷保持 `{input}`，结果保持 `{image,model,…}` 形状，因此 `project()`、打印、导出以及之后的单幅替换都照常读取。写入前核对目标是当前套图（`currentLandscapePrint`）且为宿主套图、幅号有效、图片为 3∶2。
- 宿主套图未完成时，横图状态不提供新的 `startToken`，服务端的发起命令也拒绝，避免另一次发起替换它。阅读器在该套图所在步骤显示原因「宿主套图未完成，等待宿主提交第 N 幅」并保留「删除」。宿主套图没有模型快照，不提供「应用当前模型」。这一状态写入 `.docs/story-production-lifecycle.md`，并加入 `tests/production-reader-exits.test.mjs`。

**不改的部分。** 提供方选择、服务设置、队列派发规则、调用契约和书库格式都不变。

**单向变更：无。** 不需要迁移。新增内容是文档中横图套图条目的可选字段和 `host:` 模型名，旧版本都能读取。新命令标为试验，可整体删除。

## 复用阅读器已有接口

读者操作全部走前端已用的接口，技能经 CLI 或 `api` 白名单调用，不另写：

| 用途 | 已有接口 |
| --- | --- |
| 读取故事、版本、分镜、原文、提示词记录、审核历史 | `GET sessions/<id>`、`current`、`revisions`、`source`、`prompts`、`review-history` |
| 暂停与恢复 | `POST sessions/<id>/production-control` |
| 修改设置、提示词、分镜、审核意见，指定重绘 | `POST sessions/<id>/revisions`（`stories edit`）及其 `preview` |
| 放行、参考图、标题、署名 | `review-override`、`library/<id>/reference`、`title`、`publication` |
| 横图状态、套图、发起与单幅替换 | `GET sessions/<id>/landscape`、`GET …/landscape/sets`、`POST sessions/<id>/landscape`（`startToken` 加 `artStyle` 或 `refresh:{setId,page}`） |

这些接口缺三件事，新接口只补这三件：

1. **没有接口把结果存为生成产物。** `revisions` 把内容存为手改（`server/dag-revisions.ts:99`）。手改受保护，自动修订涉及时停在「需读者处理」，每次手改又要求重新审片。
2. **没有接口记录审片结论。** 审核状态只能来自队列的审片调用或读者放行，放行不等于通过。
3. **没有接口提交图片。** 只有换画风时经修订上传首幅原图。`POST …/landscape` 对 CLI 发起的请求直接拒绝（`commandOnly`），因为它会派发付费绘图。`storyboard-summary` 与 `revisions/suggestion` 调用提供方、只返回草稿，同样拒绝 CLI。

## Phased Tasks

每个阶段结束时形成一个可单独回退的提交，并在本计划记录提交号与验证结果。改动 CLI 命令的阶段在同一提交中更新 `skills/shiqu/SKILL.md` 与受影响的示例。会话预算：第一个会话完成阶段 0–2，第二个会话完成阶段 3–5。

AR fixed: reconciled atomic write guards, read-only references, image recovery, and provider-independent landscape startup; rerun result passed.

AR risk: non-low — 共用保存事务、提供方契约和并发控制。

AR review round: 2; reviewer: reused

### 阶段 0 · 可行性探针（限 2 小时）

- [ ] 在隔离书库的集成测试里验证六件事。先在正式共用路径上完成最小探针，只加入证明六项所需的能力。通过后整理为阶段 1 的共用代码及阶段 2 的正式宿主入口：
  1. 记录式传输为编排步骤取得的提示词和 schema，与 Codex 提供方收到的相同。
  2. 重放写入后下一步推进，且队列表没有新任务。
  3. 不合 schema 的结果被拒绝，文档不变，没有故障。
  4. 审片结论安排修订，宿主写入的修订消耗一次额度，`repair-applied` 事件与队列路径相同。
  5. 一次修订之后，`refresh` 采用家族中输入相同的图片与文字，只列出真正需要生成的步骤。
  6. 有运行中任务覆盖某实例时，该实例不被列出，写入被拒绝。用两个连接在开始保存之前恢复制作或替换当前版，验证文档、回执和任务都不被本次提交修改。

  每项都另用同一结果经队列路径写入一份副本，比较两份 DAG 文档（按下文的归一化）。判定：六项都成立才进入阶段 1；任一项需要另写保存逻辑而不能复用 `resolveFree()` 与 `commit()` 时，停止并回到 AR。探针代码在阶段 2 并入正式测试，或删除。

### 阶段 1 · 提取共用代码，行为不变

- [x] `server/dag-production.ts`：从 `run()` 提出 `resolveFree()` 与 `commit()`，`run()` 改用它们。`commit()` 始终带修订额度上下文。
- [x] `server/generation.ts`：提出订阅提供方共用的 `textCall`、`recommend`、`recommendArt` 构造，以传输为参数；Codex、Claude 改用它。
- [x] 完成条件：现有 DAG 场景测试与 Codex、Claude 提供方测试不改一行照常通过，`pnpm typecheck`、`pnpm lint` 通过。

### 阶段 2 · 宿主文字与竖图

- [x] `server/host-work.ts`（新）：记录式与重放式传输、请求哈希、图片核对（新增 9∶16）与保存、拒绝原因、重放回执、同形 `paid-result` 事件。
- [x] `server/dag-production.ts`：宿主 refresh、步骤列表与写入，包括派发门槛、在途实例排除、「步骤仍在当前 `work()`」核对、删除覆盖同一实例的排队任务、等待图片的原因。
- [x] `server/dag-production.ts`、`lib/reader-api.ts`、`server/headless-cli.ts`：`stories continue --paused` 在同一事务中清除修订等待并保持暂停，有重放回执。`production-control` 的严格请求 schema 为 `continue` 增加 `paused:true` 字段。
- [x] `lib/reader-api.ts`：`GET sessions/<id>/host-work`、`POST sessions/<id>/host-work/refresh`、`POST sessions/<id>/host-work`（JSON 结果或图片上传，含步骤编号、请求哈希和操作编号），经 `saveStory` 执行，冲突返回 409 并说明原因。
- [x] `server/headless-cli.ts`：`stories work <id>`（写入命令：先 refresh 再列出步骤）与 `stories submit <id> --work <编号> --hash <请求哈希> --model <声明> --request-id <UUID> (--input result.json | --image 文件)`，`help --json` 给出示例。
- [ ] 宿主驱动夹具 `tests/fixtures/host-driver.mjs`：现有 `replies()` 返回的是解析后的 DAG 值，宿主入口要的是提供方原始 JSON。为每种调用写一个反向编码器（例如编排的 `frames[{number,…}]`、审片的问题与验收报告），宿主驱动用它生成提交，队列对照副本用同一编码器构造受控 `textCall`。夹具循环执行 refresh、生成、写入，直到没有步骤或需要读者处理。
- [ ] 等价测试 `tests/host-work-equivalence.test.mjs`（竖图部分）：一篇 4 幅故事以两个独立作品家族各制作一份，一份经队列，一份经宿主，结果来自同一编码器。每步之后比较 DAG 文档、`work()`、`lifecycle`、审核状态和完成判定，直到 completed。归一化规则：画幅编号按顺序对应，图片按内容哈希比较，忽略模型名、带作品编号的种子与请求标识、任务与尝试记录、读者控制与 CLI 保持。其余任何差异即失败。
- [ ] 测试 `tests/host-work.test.mjs`（文字与竖图部分）：派发门槛（进行中的故事被拒，只有 CLI 保持、控制为进行的故事同样被拒，暂停与停止可用）、有星标参考时的 `GET` 不写入、文字写入与 schema 拒绝、竖图比例拒绝、旧哈希与错步骤拒绝、操作编号重放、`stories continue --paused`、全程无队列任务、图片头有效但实际图像损坏时拒绝、已确认的宿主图片丢失后重新提交。
- [ ] 登记：本阶段的测试文件登记到 `tests/manifest.json` 并写明 `covers`；`scripts/test-plan.mjs` 映射 `server/host-work.ts` 与 `tests/fixtures/host-driver.mjs`。
- [x] 文档（同一提交）：`skills/shiqu/SKILL.md` 增加标为试验的宿主入口一节（暂停或 `continue --paused`、`stories work` 是写入命令、提交、审片须在新会话、拒绝后的处理；宿主写入后故事带 CLI 保持，CLI `stories resume` 之后须 `stories run` 才派发，在阅读器中恢复会解除保持），并改写「同一生产实现」一条；`.docs/use-as-skill.md` 加一个示例；`.docs/story-production-dag.md` 写明宿主结果的写入路径与免费复用；`.docs/story-production-lifecycle.md` 写明派发门槛与 `continue --paused`；`.docs/user-guide.md` 的 CLI 用法。

### 阶段 3 · 宿主横图

- [x] `server/landscape-print.ts`、`server/reader-production.ts`：宿主套图的发起、单幅替换与逐幅写入，按上文「横图」各条，包括未完成宿主套图的原因显示、服务端拒绝再次发起、不提供「应用当前模型」。
- [x] `lib/reader-api.ts`：横图发起与单幅替换增加 `drawBy:'host'` 严格选项，仅这两项对 CLI 放开。`server/headless-cli.ts`：`api` 白名单加入现有的 `GET sessions/<id>/landscape`、`GET …/landscape/sets` 和 `POST sessions/<id>/landscape`；`stories work` 列出横图步骤；`help --json` 给出「替换横图套图 X 的第 5 幅」示例。
- [ ] 测试：`tests/host-work.test.mjs` 补宿主整套横图、指定套图第 5 幅替换（其余字节不变、原套图在完成前可打印）、未完成宿主套图不提供新的发起、不带 `drawBy:'host'` 的 CLI 横图发起仍被拒；`tests/production-reader-exits.test.mjs` 补未完成宿主套图的原因与删除，按项目规则归档前后视觉证据；等价测试补一次横图单幅替换后的套图比较。
- [x] 文档（同一提交）：`skills/shiqu/SKILL.md` 的横图整套与单幅；`.docs/story-production-lifecycle.md` 的宿主套图；`.docs/user-guide.md`。

### 阶段 4 · DAG 场景覆盖

- [ ] 场景测试 `tests/host-work-scenarios.test.mjs`：按下表「适用」与「部分适用」的编号，用现有 CLI 编辑命令加宿主驱动完成该场景，断言该场景现有用例的结果，并与队列对照副本比较 DAG。现有用例中统计模型调用次数的断言，改为统计宿主写入次数。用例名带原编号。先做等价测试已覆盖不到的编号；到期未完成的编号在交付说明中列出。
- [ ] 登记到 `tests/manifest.json` 并写明 `covers`。

### 阶段 5 · 实测

- [x] 隔离书库完成定长 10 幅《庖丁解牛》、一套宿主横图和第 5 幅替换。31 次成功提交、0 次拒绝。公开 ZIP 经作品集解析器和 `unzip -t` 校验。实际 token 未提供，记录可见文字的本地估算及口径。证据见 [试制记录](../../../../../.data/evidence/host-generation/verification.md)。

### 阶段 6 · 网络与原创底稿

- [x] CLI 和创建入口支持从已准备的底稿直接新建，校验内容、出处及重放。现有原文存储与制作执行器处理底稿，准备确认保持读者控制。
- [x] 隔离测试经正式命令从两类底稿新建、读回原文、完成宿主制作并走导出。检查浏览器服务有调度器时也无隐式派发，确认错误输入与同编号冲突。两份公开包经作品集解析器验收。测试用受控产物，复用第 5 阶段的真实生成证据。
- [x] 更新技能、CLI 用例、制作及用户指南，说明外部选材、导出来源、暂停与恢复。

独立架构复核和代码复核均在第 2 轮通过。按复核结果补上了底稿重选的读写门槛、复制的参考图隔离和公开书名。以只读提供方独立启动 CLI，验证原创新建、读回原文和取得首个准备提示词。

本阶段的 [CLI 制作与导出验收](../../../../../tests/host-work.test.mjs)通过，含两类底稿各 4 幅、审片提示词的原文核对、作品集解析、重放和参考图隔离。旧范围仍缺逐步对照 DAG 产物、硬输入、有效性与读者进度，以及适用或部分适用的 39 个场景逐个与队列对照。编号 8、17、18、24、33、34、35、47、48、59 尚无相应的宿主场景。

实现里程碑为 `5c08a313`。影响测试 781 通过、3 跳过。原生测试 31 通过，类型检查和 lint 均通过。初次影响检查发现选题规则穷举缺少固定底稿状态，补齐后重跑通过。

## DAG 场景适用范围

编号对应[制作 DAG 验收索引](../../../../../.tests/story-lifecycle/SUITE.md#制作-dag-验收索引)。

| 处置 | 编号 | 原因 |
| --- | --- | --- |
| 适用 | 1、3、6、8、9、13、14、17、18、19、24、25、26、28、30、31、33、34、35、36、40、41、42、43、48、49、52、56、57、58 | 创建或编辑后，后续的准备、编排、审片、修订、重绘或横图都可由宿主完成。有修订等待的场景用 `continue --paused` |
| 部分适用 | 4、16、47 | 索引标为「部分入口待核」：手动重排和「同时更新画面描述」缺少现行入口。只覆盖现有入口能做的部分，不新增入口 |
| 部分适用 | 15 | 改名和提交等价设置适用；「在途」部分依赖运行中的任务，不适用 |
| 部分适用 | 37 | 宿主修订消耗额度直至用尽并停下适用；「继续自动修复」要求制作处于进行，会交给服务派发，不适用 |
| 部分适用 | 2 | 读者清空验收要求后的准备结果适用；宿主无效提交由 schema 拒绝，不登记提供方失败 |
| 部分适用 | 10、12 | 拒绝损坏图片、过期及并发提交、操作编号重放适用。已付费结果保存后重试和队列租约不适用 |
| 部分适用 | 59 | 宿主横图待提交或文件丢失时，竖图 ZIP 仍可导出；无宿主横图任务故障 |
| 不适用 | 5、11、20、29、50、55 | 迟到的队列结果、保存失败、任务领取与故障恢复、模型内容拦截和横图绘制失败都发生在队列或提供方。宿主路径的对应行为由写入拒绝、重放和「丢图后重新提交」覆盖 |
| 不适用 | 7 | 候选查找不在宿主范围内 |
| 不适用 | 21、22、23 | 提供方凭据、模型快照与提示词模板升级只与服务的提供方有关 |
| 不适用 | 38 | 书库升级，不涉及制作 |
| 不适用 | 27、32、39、44、45、46、51、53、54 | 索引标为不提供或已删除 |

## 验证

- 迭代：`node --test tests/host-work.test.mjs tests/host-work-equivalence.test.mjs`、`pnpm test:related`。
- 交付前：`pnpm test:pr --files <本任务路径...>`（先 `--plan`）、`pnpm typecheck`、`pnpm lint`；计划报告 `native: true` 时运行对应原生检查。`resolveFree()`、`commit()` 和生成器的提取须让现有 DAG 场景测试与 Codex、Claude 提供方测试通过。
- 试验属真实使用，按 manifest 的 `manualOnly` 方式记录，不进入自动检查。

## 风险

- **夹具成本**：反向编码器和调用次数断言的改写是最大的工作量，可能超出两个会话的预算。先做等价测试，再逐个补场景；到期未完成的场景在交付说明中列出。
- **服务同时派发**：读者在宿主工作期间恢复制作，服务会用已配置的提供方派发。写入接口在每次写入时核对派发门槛并拒绝；已经派发的付费调用无法撤回。
- **长篇耗尽宿主上下文**：数十幅的故事会让宿主中途压缩上下文。先观察信号：重复提交被拒或步骤编号错位。本次只验证 10 幅。
- **宿主自审**：审片由同一模型完成，独立性弱于分开配置的提供方。技能要求新会话审片，拾趣无法强制。
- **共用代码提取**：`resolveFree()`、`commit()` 与生成器的提取影响现有队列与提供方，靠现有场景与提供方测试兜底。


## 实施检查点

- 受控宿主流程、队列对照和调用原始 JSON 共用 `tests/host-work.test.mjs` 与现有生产夹具。已验证相同文字契约和分镜、审片与修订额度、提交重放、并发恢复、免调用图片采用、暂停中的修订和横图单幅替换。
- 当前阶段的自动检查通过。改变测试范围的检查 769 通过、3 跳过；另外运行的受控提供方与制作场景 178 通过、1 跳过；原生源测试 18 通过。宿主定向集成测试 14 通过。
- 已完成应用内浏览器的前后对照，原图和 [PDF](../../../../reviews/2026/11/28/host-generation/landscape-waiting-comparison.pdf) 留在本机审阅目录。
- CR fixed: retained paid portraits and recovery-owned jobs are protected during host takeover; rerun result passed.
- CR risk: non-low — existing queue jobs and persisted paid results.
- CR review round: 4; reviewer: reused
- 仍需逐项核对阶段 4 中所有适用和部分适用的编号。上述流程对照和实测没有替代该验收范围。


- 第一阶段实现提交 `17e40aee`。队列控制复核补上已完成查询无新保持、前端恢复等待 CLI 操作退出、以及打开阅读器时暂停仍保留已授权重试。
- 复核通过的补充路径包括重选后确认前准备、清空验收字段、手改画面换画风、40 幅局部和批量审片、范围外问题丢弃、自动幅数核对及提示词和审核历史读回。这些是宿主路径的定向证据。
- VR incomplete: 逐步归一化 DAG 对照和全部编号场景的队列副本仍待核验。隔离真实试制及队列控制核验已有独立证据。
