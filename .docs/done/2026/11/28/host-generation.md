# 宿主生成与独立底稿

## 摘要

拾趣技能可以在暂停或停止的故事中读取正式制作步骤，由宿主提交文字、审片结果、竖图和横图。持久化、审片和导出沿用正式制作流程。独立底稿可从原创或选定网页正文直接创建，由单独需求验收。[宿主生成需求](../../../../reqs/2026/11/28/req-host-generation.md) · [独立底稿需求与兼容](../../../../reqs/2026/11/28/req-standalone-manuscripts.md)

## 最终验收

VR passed: all acceptance criteria complete

VR risk: non-low — executable acceptance scope and queue handoff.

VR review round: 2; reviewer: reused

CR passed: no major findings.

| 验收项 | 实证 |
| --- | --- |
| 读取步骤、写入文字、最终提示词 | 正式 CLI 核对准备、编排、结语、自动幅数、审片和修订的载荷与 schema。自定义制作要求、验收、画风、画面描述进入正式提示词。无效 JSON 拒绝且不留下产物或宿主故障。独立 CLI 进程提交、重放后读回待确认状态。 |
| DAG 状态与场景 | 25 个竖图保存检查点、7 个横图保存检查点及 39 个现行编号的可执行分支。六项探针补验通过。 |
| 审片与免调用 | 审片结论触发修订或阻断；同一修订恢复旧提纲和原图，无需发出新提纲或绘图请求。 |
| 竖图、横图及来源 | 竖图接受三种约定尺寸并拒绝损坏与错误比例。横图逐幅保存及单幅替换，旧套图在替换期间仍可打印。用量标识记录宿主模型，原文和披露可导出。确认丢失的宿主图重交后解除故障。 |
| 冲突和队列接续 | 旧哈希、已过期步骤、错误版本、跨作品横图和重叠在途任务拒绝。保留已授权恢复；宿主保存移除重叠待领取任务，显式恢复只绘制其余缺图。 |
| 隔离试制 | 《庖丁解牛》10 幅竖图及 10 幅横图，第 5 幅横图替换。31 次提交成功、零拒绝。ZIP 通过作品集解析和完整性校验。用 `o200k_base` 估算可见文字输入 66,357 token、输出 9,785 token。订阅未返回实际推理与图像用量。 |

[执行记录 C070–C075](../../../../../.tests/story-lifecycle/RUNS.md) · [CLI 进程验收](../../../../../tests/cli-service.test.mjs) · [阶段和编号证据](../../../../plans/2026/11/28/plan-host-generation.md#补验) · [横图界面对照](https://github.com/yysun/shiqu/blob/6370cf3c0d15e8a6c11e7f0b17b6cd9fc8535a4b/.docs/reviews/2026/11/28/host-generation/landscape-waiting-comparison.pdf) · [真实试制](../../../../../.data/evidence/host-generation/verification.md)

本轮影响检查 28 项通过。CLI 回环进程补验 1 项通过，类型检查、lint 和测试账本校验通过。原 345 项变更检查和 C070–C074 的结果继续支撑本轮验收。[本轮影响记录](../../../../../.data/test-plans/2026-11-28T16-08-30-090Z-c7322c16/run.json) · [C075 运行记录](../../../../../.tests/story-lifecycle/RUNS.md)

## 交付备注

实现里程碑为宿主提交 `17e40aee`、队列控制 `c64e005d`、独立底稿 `5c08a313`、首轮对照 `87834bf0` 和完整编号证据 `2d146d49`。宿主入口保留试验标记。四项历史读者行为单列为产品缺口，独立于本故事的验收。[历史读者行为](../../../../plans/2026/11/28/plan-host-generation.md#历史读者行为) · [CLI 用法](../../../../use-as-skill.md#用宿主完成已暂停的故事)

## c2c94da3 归档的独立验收

Both manuscript acceptance criteria are evidenced. Original and web manuscripts start paused, preserve their source and credits, replay after confirmation, reject reselection, complete without queue inference, and export four readable images each. Independent copies use distinct reference-image identities. The broader impact run was still in progress during this review.

VR incomplete: per-step DAG equivalence and the queue comparison for all 39 applicable numbered scenarios remain unverified. Ten cases still lack a matching host scenario: 8, 17, 18, 24, 33, 34, 35, 47, 48, and 59.
