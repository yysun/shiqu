# 版本改动 Test Cases

Case IDs use `CHANGES-C001`, `CHANGES-C002`, and so on. Keep retired IDs; never reuse them.

## CHANGES-C001 — 手动检查更新给出明确结果

- State: READY
- Priority: P1
- Type: BUSINESS_E2E
- Requirement / Risk: RS5, `76106876`、`2ca9d691`
- Automation: HYBRID
- Owner: Yiyi Sun
- Target Release: 0.18.0

### Objective

在桌面控制台页脚点「检查更新」后，读者看到明确的结果：联网时显示已是最新，断网时显示暂时无法检查。发现新版的分支签核前无法观察，记在签核记录的残余风险中，不属于本用例。

### Preconditions

- SMOKE-C001 已通过。

### Test Data

- 候选安装包。签核时 GitHub 上的最新正式版应为 0.17.x，低于候选版本。

### Runner Instructions

- 联网时在候选安装包的控制台点页脚「检查更新」。
- 保持同一控制台，在联网检查后关闭网络并立即再点一次。记录提示和网络不可达的证据，再恢复网络。

### Expected Outcome

- 联网：显示「已是最新版本。」。
- 断网：显示「暂时无法检查更新，请稍后重试。」。

### Negative Assertions

- 断网时不显示「已是最新版本。」。两种情况下都不出现下载入口。

### Evidence Required

- 两次点击后的控制台截图。

## CHANGES-C002 — 保存修订后从所属制作步骤继续

- State: READY
- Priority: P0
- Type: BUSINESS_E2E
- Requirement / Risk: RS2, RS5, `2ef45aa5`, `e4fbed88`, `c566d274`
- Automation: HYBRID
- Owner: Yiyi Sun
- Target Release: 0.18.0

### Objective

审核中、已暂停及已完成的作品都能保存独立新版。需要重新制作时，读者明确继续后才开始。

### Preconditions

使用隔离书库和受控提供方，可模拟三个状态。

### Test Data

三篇各有四幅的作品，各做一处需要复核的配文修改。

### Runner Instructions

按 [STORY-LIFECYCLE-C045](../story-lifecycle/CASES.md#case-c045) 核对三个入口。保存后重新打开最新版本，再从对应制作行继续。

### Expected Outcome

新版保留修改并显示「已保存，等待继续」。继续后从需要复核的步骤推进。

### Negative Assertions

保存到继续前没有模型调用。原版内容和图片没有被覆盖。

### Evidence Required

三个入口的版本编号、保存与继续界面、继续前后的模型调用数。

## CHANGES-C003 — 修订前查看准确的成图影响

- State: READY
- Priority: P1
- Type: INTEGRATION
- Requirement / Risk: RS2, RS5, `7d60bd5e`, `e43742b0`, `e4fbed88`
- Automation: HYBRID
- Owner: Yiyi Sun
- Target Release: 0.18.0

### Objective

读者在批准修订前看到会失效的已有成图，换画风时可在实际执行的位置跟踪转换。

### Preconditions

使用独立书库、受控提供方和可阻塞的任务回执。

### Test Data

部分已有成图的故事、含手改画面描述的故事，以及已有图片后来丢失的故事。

### Runner Instructions

修改叙事详略、换画风，各核对预览与保存后继续。结合 [STORY-LIFECYCLE-C055](../story-lifecycle/CASES.md#case-c055)、[C057](../story-lifecycle/CASES.md#case-c057) 和 [C061](../story-lifecycle/CASES.md#case-c061) 验证实际派发。

### Expected Outcome

重编预览只把实际保存且会失效的成图计入失效提示，未知幅数提示待编排和审核确定。换画风的转换行在需复核时出现在审核之前，绘图在后。已确认丢失的图单独提示。

### Negative Assertions

未生成图片的画幅不计为原图失效。保存不派发绘图，重编经过确认才舍弃将失效的手改内容。

### Evidence Required

各分支预览、步骤顺序、保存前后原图数与受控调用顺序。

## CHANGES-C004 — 退出分镜编辑时保护手改

- State: READY
- Priority: P1
- Type: BUSINESS_E2E
- Requirement / Risk: RS2, RS5, `7d60bd5e`, `e43742b0`
- Automation: HYBRID
- Owner: Yiyi Sun
- Target Release: 0.18.0

### Objective

读者在逐幅编辑或合并分镜后能保留正在写的内容，或有意丢弃草稿后回到剧本。

### Preconditions

控制台已启动。使用至少四幅且每幅文字可辨识的隔离样本。

### Test Data

分别在单幅配文和两幅合并的预览中输入可识别的改动。

### Runner Instructions

用关闭、点击外侧、Esc 和返回离开有改动的编辑器，确认可留在编辑器继续写。再试显式取消和正式保存。

### Expected Outcome

有未保存内容时，每个离开路径都先确认；选择保留时输入仍在。剧本内取消只丢弃编辑，剧本保持打开。保存合并后幅号和留下的文字符合预览。

### Negative Assertions

放弃草稿与关闭都不会新建版本。合并预览没有确认保存前，原有分镜不被清除。

### Evidence Required

退出分支、草稿及剧本界面、保存前后版本数和幅号。

## CHANGES-C005 — 首次确认显示估算，审核显示实际幅数

- State: READY
- Priority: P1
- Type: INTEGRATION
- Requirement / Risk: RS5, `9802615d`, `2dbeb3d4`, STORY-LIFECYCLE-C069
- Automation: AUTOMATED
- Owner: Yiyi Sun
- Target Release: 0.18.0

### Objective

读者通过叙事详略设置展开程度，并在适当阶段看到估算或实际幅数。

### Preconditions

隔离书库与受控模型；审核可保持在途。

### Test Data

预计七幅、设置「简短」、实际八幅的新故事。

### Runner Instructions

按 [STORY-LIFECYCLE-C069](../story-lifecycle/CASES.md#case-c069) 运行读者回归。另用现有正式服务测试验证完整分镜未完成制作时拒绝刷新请求，支持的确认版阶段仍可刷新。

### Expected Outcome

首次确认只显示一条估算。审片中及完成后显示实际幅数。完整分镜在审片到绘图完成期间时，旧页面或 CLI 的刷新命令被拒绝。

### Negative Assertions

读者界面不显示建议刷新入口。被拒绝的刷新不产生任务，已有制作继续，估算不覆盖最终幅数。

### Evidence Required

估算与实际幅数的渲染、详略保存值、前后请求结果与准备调用次数。

## CHANGES-C006 — 对单条审片意见应用修订建议

- State: READY
- Priority: P0
- Type: BUSINESS_E2E
- Requirement / Risk: RS2, RS5, `2dbeb3d4`, `.docs/user-guide.md` 审片与修订
- Automation: HYBRID
- Owner: Yiyi Sun
- Target Release: 0.18.0

### Objective

读者可针对单条审片意见自动修改并保存新版，也可只把建议写入手动编辑草稿。

### Preconditions

使用隔离书库和受控文字提供方。准备保留局部问题的已阻断审片稿。

### Test Data

分别是画面描述、配文和结语问题，另备一份其他窗口已更新的旧草稿。

### Runner Instructions

在读者界面执行「自动修改」和「手动修改 → 应用修订建议」。结合 [正式修订调用测试](../../tests/production-dag-scenarios.test.mjs) 核对每次请求与未保存的草稿。

### Expected Outcome

自动修改一次只请求一个字段并保存新版，停在等待继续。手动路径只填写目标字段，其他草稿改动保留，点击保存才创建新版。过期的意见或草稿提示重新载入。

### Negative Assertions

应用建议不自行绘图或复核；过期请求不发起文字调用；无变化结果不产生新版本。

### Evidence Required

两条界面路径、三个字段、旧快照与无变化分支的结果、版本编号与文字、复核、绘图调用计数。

## CHANGES-C007 — 自动修订路由到事实出错的字段

- State: READY
- Priority: P1
- Type: INTEGRATION
- Requirement / Risk: RS2, RS5, `2dbeb3d4`, STORY-LIFECYCLE-C066
- Automation: AUTOMATED
- Owner: Yiyi Sun
- Target Release: 0.18.0

### Objective

画面描述中的局部事实错误用画面修订处理，有效修改后复核。

### Preconditions

使用正式制作协调器、隔离书库和受控回执。

### Test Data

二十八幅分镜，第 23 和 24 幅的画面描述含原文没有的足伤，配文正确。

### Runner Instructions

按 [STORY-LIFECYCLE-C066](../story-lifecycle/CASES.md#case-c066) 分别运行有效修订与返回原文的停机分支。

### Expected Outcome

只派目标幅的画面修订；有效修改后复核。无变化时停止自动派发，列出受影响画幅。

### Negative Assertions

没有旁白改写、隐式重编或未通过审核就发起的绘图。

### Evidence Required

审核问题、修订调用类型及目标幅、复核或停机结果、绘图调用顺序。

## CHANGES-C008 — 确认后可清理无法使用的旧备份

- State: READY
- Priority: P0
- Type: INTEGRATION
- Requirement / Risk: `1fb7a75a`、`9f0e9383`，[旧备份清理](../../.docs/reqs/2026/11/27/req-legacy-backup-cleanup.md)
- Automation: AUTOMATED
- Owner: Yiyi Sun
- Target Release: 0.18.0

### Objective

确认后可清理缺少归属记录的旧升级备份。仍被回退记录引用的快照受到保护。清理短暂中断后能重试，仍有残留时给出明确结果。

### Preconditions

通过正式桌面维护入口执行，仅使用临时书库和备份目录。

### Test Data

缺少 `.origin.json` 的可识别旧快照、仍被回退引用的保护快照、模拟短暂清理错误和仍有残留的样本。

### Runner Instructions

在隔离目录列出快照并分别尝试未确认、已确认及受保护删除。用故障注入核对删除重试和残留报告，并检查目标目录及原书库。

### Expected Outcome

已确认且未受保护的旧快照完全清除。短暂文件错误触发有限重试。仍有残留时报告对应目录或文件。

### Negative Assertions

未确认删除、受保护快照的删除均被拒绝。隔离书库保持原样，残留目录存在时不会报告成功。

### Evidence Required

各类样本的维护入口结果、删除后的目录状态和异常分支的测试记录。

## CHANGES-C009 — CLI 共享书库服务与继续制作授权

- State: READY
- Priority: P0
- Type: INTEGRATION
- Requirement / Risk: RS1, RS2, `2be95ef3`、`6a3cdc21`
- Automation: AUTOMATED
- Owner: Yiyi Sun
- Target Release: 0.18.0

### Objective

书库空闲时 CLI 能启动一次服务并在并发调用间共享。已有服务在线时查询、修改和制作共用同一实例，等待授权和故障停点准确显示。

### Preconditions

通过正式命令启动，使用隔离书库、临时本机端口与受控推理回执。

### Test Data

并发冷启动、同库在线工作进程，以及已保存、等待审片和故障故事。

### Runner Instructions

核对 `tests/cli-service.test.mjs` 中的并发冷启动、共享制作、浏览器继续、终止并重启等场景。

### Expected Outcome

同一书库只有一个持锁实例。CLI 保存和有限运行保留停点，浏览器明确继续后才获得生产授权。停服中断的已授权全量制作重启后继续。

### Negative Assertions

无授权时无绘图，不重复派发同一请求。错误端点不接收业务请求。

### Evidence Required

服务实例与任务回执，受控调用记录，停止与恢复结果。

## CHANGES-C010 — 桌面接入与共享服务停服

- State: READY
- Priority: P0
- Type: INTEGRATION
- Requirement / Risk: RS1, RS2, `dedc1aaf`、`6a3cdc21`
- Automation: AUTOMATED
- Owner: Yiyi Sun
- Target Release: 0.18.0

### Objective

桌面接入同库同版服务并保留进程和地址。常规停服等待已领取步骤保存，立即停止取消在途请求，桌面准确区分正常停止和连接故障。

### Preconditions

使用正式 CLI、桌面控制通道、原生控制器测试及隔离书库。

### Test Data

常驻和短时服务，受控在途任务，外部终端停止及异常断开。

### Runner Instructions

执行共享服务接入、停服、收尾和强停测试，结合原生控制器检查重启和退出状态。

### Expected Outcome

接入保留持锁进程、阅读地址与服务设置。常规停止停止领取新任务并等待保存。立即停止能取消在途任务。正常停止后可重启同一书库。

### Negative Assertions

不中断不兼容或接入失败的已有服务。不把异常断开当作正常停止。

### Evidence Required

接入前后实例与地址，停止应答和状态投影，原生测试结果。

## CHANGES-C011 — 横图套图与横版、Letter PDF 试印

- State: READY
- Priority: P0
- Type: INTEGRATION
- Requirement / Risk: RS2, RS5, `b8337d5d`、`4c3776fc`、`014b48b5`、`ff3f9a9a`
- Automation: HYBRID
- Owner: Yiyi Sun
- Target Release: 0.18.0

### Objective

每套横图保留自己的画风与稿件；读者按套重试或删除，按指定套图导出历史稿件或保留缺图位置的试印稿。

### Preconditions

使用隔离书库、受控绘图和生产导出接口；沿用已完成的窄屏与桌面浏览器证据。

### Test Data

历史完整套图、暂停或未完成套图、横图丢失的作品、可另绘的当前版本。

### Runner Instructions

核对候选上横图丢失恢复、历史套和试印选择、独立画风、删除及在途保护的自动回归。核对既有浏览器画风确认及横版、Letter 导出证据的构建来源。

### Expected Outcome

两种 PDF 使用选中套图及对应分镜。未完成套图保留配文和缺图位置。可安全确认删除当前或历史套图。

### Negative Assertions

删除不改其他套图或竖图，不接受仍在途或过期操作。导出不启动绘图。

### Evidence Required

候选测试摘要及此前正式导出、控件和隔离场景证据。

## CHANGES-C012 — 服务在线时创建一致的书库快照

- State: READY
- Priority: P0
- Type: INTEGRATION
- Requirement / Risk: RS3, `6a3cdc21`
- Automation: AUTOMATED
- Owner: Yiyi Sun
- Target Release: 0.18.0

### Objective

CLI 和桌面能在服务在线且无在途任务时创建并校验快照。正在写入时反馈任务尚未收尾。

### Preconditions

使用由正式服务持锁的隔离书库和独立快照目录。

### Test Data

空闲的共享服务和持有未完成步骤的共享服务。

### Runner Instructions

在在线制作结束前后通过命令及桌面维护入口取备份，验证快照完整性和目录状态。

### Expected Outcome

空闲时的桌面、CLI 快照均可校验。忙碌时明确拒绝，待任务保存可重新发起。

### Negative Assertions

拒绝分支不创建备份目录。快照不含服务的私有状态。

### Evidence Required

两种入口的结果，拒绝后的目录检查和快照校验记录。

## CHANGES-C013 — 横图只更新一幅并继承可用套图

- State: READY
- Priority: P0
- Type: INTEGRATION
- Requirement / Risk: 3ea536fb、a4962418
- Automation: AUTOMATED
- Owner: Yiyi Sun
- Target Release: 0.19.0

### Objective

从原套图只重绘指定一幅，并在内容相符的修订版使用继承的套图。

### Preconditions

候选正式本机 API 与受控绘图提供方可用。

### Test Data

两套画风不同的完整横图，各有至少三幅。另有沿用画幅顺序的重绘修订及换画风修订。

### Runner Instructions

运行 production-reader-exit-flows 的单幅更新及继承套图用例。检查正式 PDF 数据源与图片哈希。

### Expected Outcome

重绘使用源套图画风。更新期间原套图仍可导出。完成后只有指定幅的图像变化，旧套图可按原 ID 导出。修订后能选用继承套图，历史套图按当时的配文和幅序导出。

### Negative Assertions

不给未选画幅派发，其他套图及竖图没有变化，导出无跨套图图像。

### Evidence Required

派发页码、图片哈希、原套图及修订版导出结果。

## CHANGES-C014 — 从书架浏览横幅并导出当前套图

- State: READY
- Priority: P0
- Type: BUSINESS_E2E
- Requirement / Risk: b2d28f7d、6c68b53b
- Automation: AI_BROWSER
- Owner: Yiyi Sun
- Target Release: 0.19.0

### Objective

从书架和制作步骤可打开横图套图，并按选中的套图导出。

### Preconditions

候选内置服务、应用内浏览器与隔离书库可用。

### Test Data

有竖图的三篇作品，分别有完整横图、部分横图、无横图。试印数据含不同配文。

### Runner Instructions

从书架和制作步骤打开套图。查看横图图片、幅号和配文，导出横版 PDF，从封面回读竖版。核对「作品导出」和「没有横幅」两个入口。

### Expected Outcome

书架「横幅」打开最近完成的一套。制作步骤可选择具体套图，部分套图保留缺图位置。PDF 与当前套图匹配。「没有横幅」打开画风确认。

### Negative Assertions

浏览及 PDF 导出不启动绘图。取消画风确认不创建套图。封面和标题仍通往竖版。

### Evidence Required

关联横幅入口、完整与缺图套图、横版 PDF 页序及套图选择的截图和导出文件检查。

## CHANGES-C015 — 宿主交接后队列只处理剩余任务

- State: READY
- Priority: P0
- Type: INTEGRATION
- Requirement / Risk: 17e40aee、c64e005d
- Automation: AUTOMATED
- Owner: Yiyi Sun
- Target Release: 0.19.0

### Objective

由宿主处理故事工作并显式恢复队列。

### Preconditions

候选正式 CLI、独立回环服务、隔离书库与受控模型可用。

### Test Data

暂停及进行中的故事，包含在途、待领取和已经保存的画幅。

### Runner Instructions

通过 stories work 和 stories submit 提交并重放合法结果，尝试提交旧工作或冲突工作；使用正式恢复路径接续。

### Expected Outcome

有效文字和图像保存对应步骤，重放返回原回执。队列恢复后只绘其余缺图。

### Negative Assertions

返回无效或冲突时不得覆盖现有结果，不重复派发已保存的画幅，宿主提交不解除暂停。

### Evidence Required

公开 CLI 回执、保存状态及派发画幅。可复用 STORY-LIFECYCLE-C075 的同候选实测。

## CHANGES-C016 — 从独立底稿创作并保留导出出处

- State: READY
- Priority: P0
- Type: INTEGRATION
- Requirement / Risk: 5c08a313
- Automation: AUTOMATED
- Owner: Yiyi Sun
- Target Release: 0.19.0

### Objective

从原创及已选网页底稿新建，交给宿主制作后导出，保持来源和署名。

### Preconditions

候选正式 CLI、隔离书库、受控文字与图片结果可用。

### Test Data

一份原创及一份带网址与许可依据的网页底稿，原作者有别于制作署名。

### Runner Instructions

用 stories create 创建并重放，用 stories source 读回，提交制作，导出公开 ZIP。

### Expected Outcome

每份输入只建一部暂停作品。确认保留暂停。导出保留正文、合适的来源字段、原作者、制作署名和全部成图。

### Negative Assertions

重用同一请求号提交不同内容时拒绝，尝试重选底稿时拒绝。无需回读网页或调用队列。

### Evidence Required

CLI 回执、两种来源的验证，以及 ZIP 的出处、署名和全幅图检查。

## CHANGES-C017 — 升级共享生成设置并保留已配置服务

- State: READY
- Priority: P0
- Type: COMPATIBILITY
- Requirement / Risk: RS1, RS3, RS5 · `da1e361a`, `6b11535f`, `bea0961b`
- Automation: HYBRID
- Owner: Yiyi Sun
- Target Release: 1.0.0

### Objective

- 已有桌面和 CLI 用户升级后仍可读取配置，保存新文字服务时有可验证的设置回退路径。

### Preconditions

- 0.19.0 的 v2 设置库副本、候选桌面和 CLI、干净的隔离配置目录。

### Test Data

- 含现有文本和独立图片设置的合成配置，以及分别模拟全新 macOS 和 Windows CLI 的输入。

### Expected Outcome

- 两入口读取同一保存值；CLI 私有标准输入更新可在设置页读回。首次保存新增文字服务前留下可校验备份。在另一目录用旧版读取备份时，旧模型及图片设置仍可用。
- 全新 macOS CLI 默认走 Codex 订阅，Windows 提示选择服务。关闭生成后再启用，已保存的服务参数仍可选用。

### Negative Assertions

- 测试连接只检查已保存配置。界面和 HTTP 响应不返回密钥。作品库版本和内容未改变；取消首次配置不写入部分设置。

### Evidence Required

- 两入口读回、平台分支与配置回退证据，备份校验摘要和脱敏截图。

## CHANGES-C018 — 新文字服务与暂不绘图

- State: READY
- Priority: P0
- Type: BUSINESS_E2E
- Requirement / Risk: RS2, RS5 · `87aad844`, `6b11535f`
- Automation: HYBRID
- Owner: Yiyi Sun
- Target Release: 1.0.0

### Objective

- 选择新增文字服务的读者可完成文字审核，并按需为同一作品续做插图。

### Preconditions

- 候选应用与隔离书库，使用受控文本与绘图回执；不调用真实付费模型。

### Test Data

- Claude API、DeepSeek 与兼容服务的合成响应，兼容服务的本机和远程 HTTPS 配置，已保存的图片配置和一篇短篇。

### Expected Outcome

- 三类文字服务的结构化结果可供正式流程采用。没有图片配置时作品停在文字审核；保存图片服务并将当前模型设置应用到该版后，可继续绘图并保留已审核文字。
- 仅本机或 CLI 可保存远程兼容地址，切换该地址时原密钥被清除。

### Negative Assertions

- 暂不绘图时发出的绘图请求为零；测试连接不发送正文，远程地址变更不复用旧地址的密钥。

### Evidence Required

- 提供方契约输出、同一作品审核与补图前后的状态、经过脱敏的请求计数及地址变更结果。

## CHANGES-C019 — 随包古典书库及可选向量

- State: READY
- Priority: P1
- Type: INTEGRATION
- Requirement / Risk: RS5 · `11f163e7`, `aa2ad957`, `bea0961b`, `21d9a383`
- Automation: HYBRID
- Owner: Yiyi Sun
- Target Release: 1.0.0

### Objective

- 首次安装即可查阅古典原文与故事卡，需要语义查找时可选择预制向量或逐书自建。

### Preconditions

- 候选桌面与 npm 包、隔离设置和作品目录、本地匹配的 Ollama 嵌入模型。

### Test Data

- 一部随包古典、一部自建索引测试书、已锁定摘要的 `classics-v0.19.0` 向量 ZIP。

### Expected Outcome

- 空目录启动能按封面进入正式选材，读取原文与故事卡。桌面控制台及 `books install-vectors` 能从对应书库版本安装已验证的向量。启用后语义查找命中可核验出处的故事卡。自建入口可为另一本书建索引。

### Negative Assertions

- 应用包不附带预制向量。向量缺失、损坏或语料不匹配时仍能文字查找，坏包不替换可用索引。向量发布不改变 GitHub Latest 应用发布。

### Evidence Required

- 候选包版本、空库选材截图、下载或拒绝记录、安装摘要、可回读的命中及 GitHub Latest 状态。

## CHANGES-C020 — 三种选题方式与公开资料出处核对

- State: READY
- Priority: P0
- Type: BUSINESS_E2E
- Requirement / Risk: RS2, RS5 · `e09231ea`, `ef6274cd`, `3d6efcdf`
- Automation: HYBRID
- Owner: Yiyi Sun
- Target Release: 1.0.0

### Objective

- 按章节、情节或主题找到故事，从原文核实候选，并可用同一入口更换一部作品的选题。

### Preconditions

- 候选应用和隔离书库。由受控模型返回可核实和虚构两类候选。

### Test Data

- 内置原文、书名和卷号、已知情节、主题、可读取的公开正文及仅目录地址。

### Expected Outcome

- 三种方式保留各自条件；章节显示匹配章节或故事卡。公开链接以正文为查找范围，候选能回读对应段落。重选取消后仍显示原作品，提交后才切换选题；CLI 能按章节条件查找自选来源。

### Negative Assertions

- 仅目录不被用作正文，检索不推荐原文无法支持的候选。选材阶段未派发分镜或绘图任务。

### Evidence Required

- 各方式的输入、结果和核对原文，目录拒绝、取消与提交的作品版本，以及 CLI 查询回执。

## CHANGES-C021 — 按批续找、暂停和恢复候选

- State: READY
- Priority: P1
- Type: BUSINESS_E2E
- Requirement / Risk: RS5 · `e09231ea`, `83b2c7ef`, `ef6274cd`
- Automation: HYBRID
- Owner: Yiyi Sun
- Target Release: 1.0.0

### Objective

- 读者可查看并提交已有结果，按需续找新候选，自选书籍待选任务重开后可恢复进度。

### Preconditions

- 候选应用和隔离书库，受控结果含新增、重复、空批和错误。

### Test Data

- 一本内置书及一本自选书各一组条件；自选书保存上限的受控夹具。

### Expected Outcome

- 首次仅查一批，每批推荐至多五条；续找时已有结果可选择和提交。暂停、离开、提交、失败或空批后停止。自选书籍重开后能读回条件和候选，再续找；达到 40 批时可从已有候选选择或修改条件。

### Negative Assertions

- 重复候选不追加，迟到的响应不改变已提交的选题，重开不自动发起生成。

### Evidence Required

- 首批与续批的结果及调用记录，重开、上限和各停止分支的界面或受控流程证据。

## CHANGES-C022 — 粘贴已有原文进入制作确认

- State: READY
- Priority: P0
- Type: BUSINESS_E2E
- Requirement / Risk: RS2, RS5 · `83b2c7ef`, `ef6274cd`
- Automation: HYBRID
- Owner: Yiyi Sun
- Target Release: 1.0.0

### Objective

- 读者可把一篇已有原文保存为故事并核对设置，再决定是否制作。

### Preconditions

- 候选应用、隔离书库、受控准备服务。

### Test Data

- 一篇短文、可选作者与标题，以及空白和超出 12,000 字的正文。

### Expected Outcome

- 从新建故事进入「用已有原文」，保存后在制作确认读回原文与所填署名。可省略作者和标题。在点「开始制作」后才进入制作。

### Negative Assertions

- 空白或过长正文不创建作品。确认前无分镜、绘图或外部资料检索调用。

### Evidence Required

- 输入边界、保存后重读、制作确认及点击前后派发记录。

## CHANGES-C023 — 同库多会话制作与隔离

- State: READY
- Priority: P0
- Type: INTEGRATION
- Requirement / Risk: RS2, RS5 · `7a6613a8`, `5a5a645c`
- Automation: AUTOMATED
- Owner: Yiyi Sun
- Target Release: 1.0.1

### Objective

- 同时制作不同故事，确认排队、停点和绘图配置互不干扰。

### Preconditions

- 同版 CLI、隔离书库和可控模型回执。

### Test Data

- 两篇不同故事、重复运行请求、不同画幅和排队中的独占操作。

### Expected Outcome

- 首篇未完成时第二个会话能查询、新建并运行另一篇，共用同一实例。排队时仍受理故事请求，取消一篇不终止另一篇。

### Negative Assertions

- 重复运行同一篇返回冲突。停在审片的故事不绘图，临时凭据和画幅设置不串用。

### Evidence Required

- `tests/cli-service.test.mjs` 各分支的结果、进程复用和派发断言。

## CHANGES-C024 — 桌面接入制作中的 CLI 服务

- State: READY
- Priority: P0
- Type: INTEGRATION
- Requirement / Risk: RS1, RS2 · `7f314cfe`, `7a6613a8`
- Automation: AUTOMATED
- Owner: Yiyi Sun
- Target Release: 1.0.1

### Objective

- 用户可以在故事制作中打开桌面阅读器。

### Preconditions

- 同版桌面服务入口和 CLI，隔离书库，受控延迟模型。

### Test Data

- 单篇及双篇制作、审片停点、接管中断和接管失败。

### Expected Outcome

- 制作步骤完成前，桌面沿用服务进程并打开书架。接管后按各篇授权继续，CLI 结束后桌面仍可读。

### Negative Assertions

- 接管不重复制作或越过审片停点。接管失败或取消不损坏原服务。

### Evidence Required

- `tests/cli-service.test.mjs` 中桌面接入、取消、回退和停点断言。

## CHANGES-C025 — 按主题查找后的收起与更换

- State: READY
- Priority: P1
- Type: UI
- Requirement / Risk: RS5 · `34c19aef`
- Automation: HYBRID
- Owner: Yiyi Sun
- Target Release: 1.0.1

### Objective

- 查找后显示选定主题，读者可以返回主题列表。

### Preconditions

- 候选阅读器、隔离书库和受控选题。

### Test Data

- 预设主题、自定义主题及已勾选候选。

### Expected Outcome

- 选预设主题后立即收起。自定义主题在发起查找后收起。点击「更换」重新显示列表。

### Negative Assertions

- 输入自定义主题时不提前收起。仅展开列表不清掉候选或勾选。

### Evidence Required

- 两条路径收起、展开和选择保留的界面记录。

## CHANGES-C026 — 重选后的审片依据

- State: READY
- Priority: P0
- Type: CONTRACT
- Requirement / Risk: RS2, RS5 · `8f041d61`
- Automation: AUTOMATED
- Owner: Yiyi Sun
- Target Release: 1.0.1

### Objective

- 审片以已选原文和改编要求为准。

### Preconditions

- 候选正式审片调用与受控模型。

### Test Data

- 旧检索主题与新原文不相符，分别使用未核实和已核实的选题说明。

### Expected Outcome

- 未核实主题关联时传入新原文及制作和验收要求。核实后保留主题及选题理由。

### Negative Assertions

- 不以旧检索词否决新原文。

### Evidence Required

- `tests/production-dag-call-contract.test.mjs` 中两类审核输入和断言。

## CHANGES-C027 — 故事开场的时空依据

- State: READY
- Priority: P1
- Type: CONTRACT
- Requirement / Risk: RS5 · `98534f57`
- Automation: AUTOMATED
- Owner: Yiyi Sun
- Target Release: 1.0.1

### Objective

- 首批分镜收到交代时间、地点、人物和行动的要求。

### Preconditions

- 候选分镜调用和受控回执。

### Test Data

- 首批与续批分镜的提示词。

### Expected Outcome

- 首批含一次开场要求，时间或地点不详时只能采用原文支持的范围。

### Negative Assertions

- 不要求编造年月或地名，续批不重复开场。

### Evidence Required

- `tests/prompt-contracts.test.mjs` 的调用断言与首幅指令核对。只验证输入契约。
