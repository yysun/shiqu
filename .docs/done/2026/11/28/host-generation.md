# 宿主生成与独立底稿

**状态：本地实现检查点，整项验收仍开放。** `c2c94da3` 归档了当时的证据，整体 VR 为 incomplete。独立底稿另有[需求与兼容说明](../../../../reqs/2026/11/28/req-standalone-manuscripts.md)。

后续补验覆盖两条制作路径的 25 个竖图检查点、横图从发起至单幅替换的 7 个检查点、以及 39 个编号的现行可执行分支。四类历史操作还有门槛差异：保留原画幅身份的重排、配文编辑联动画面更新、编辑器入画人物提示、在已有局部审片阻断时首次选择结语。整体 VR 仍未签核。[逐案证据与边界](../../../../plans/2026/11/28/plan-host-generation.md#补验) · [横图对照 PDF](../../../../reviews/2026/11/28/host-generation/landscape-waiting-comparison.pdf)

## 摘要

拾趣技能可以把宿主找到的网络文本或原创底稿直接保存为目标书库中的新作品。作品创建即暂停，确认制作也保留当前控制。宿主读取正式制作提示词，逐步提交文字、审片和图片。拾趣沿用制作 DAG 的校验、审片判定、版本保存与导出。

实现里程碑依次为宿主提交 `17e40aee`、队列控制 `c64e005d` 和独立底稿新建 `5c08a313`。[需求](../../../../reqs/2026/11/28/req-host-generation.md) · [实施与验收](../../../../plans/2026/11/28/plan-host-generation.md)

## 验证

- 原创和网络底稿各完成 4 幅，逐步执行正式 CLI 契约，零队列推理。两份公开 ZIP 均通过作品集解析器，核对了正文、出处、署名和画幅。另用独立 CLI 进程验证两类底稿的新建、原文读回和正式准备提示词。[集成用例](../../../../../tests/host-work.test.mjs)
- 隔离试制《庖丁解牛》完成 10 幅竖图和 10 幅横图。替换第 5 幅横图后，其余 9 幅的 SHA-256 一致。31 次宿主提交全部接受，公开 ZIP 通过作品集解析器及 ZIP 完整性校验。[试制记录](../../../../../.data/evidence/host-generation/verification.md)
- 影响测试 781 项通过、3 项跳过。原生测试 31 项通过，类型检查与 lint 通过。[影响测试记录](../../../../../.data/test-plans/2026-11-28T14-54-42-226Z-4c46b75b/run.json)

## 交付备注

宿主生成保留试验标记。独立底稿入口已验收。宿主与队列的逐步保存通过隔离测试，整项验收仍开放。书库格式沿用现行版本，网络底稿的出处和使用依据由宿主提供。公开包将原作者与连环画制作署名分别保留。[CLI 用法](../../../../use-as-skill.md#用宿主完成已暂停的故事)

## c2c94da3 归档的独立验收

Both manuscript acceptance criteria are evidenced. Original and web manuscripts start paused, preserve their source and credits, replay after confirmation, reject reselection, complete without queue inference, and export four readable images each. Independent copies use distinct reference-image identities. The broader impact run was still in progress during this review.

VR incomplete: per-step DAG equivalence and the queue comparison for all 39 applicable numbered scenarios remain unverified. Ten cases still lack a matching host scenario: 8, 17, 18, 24, 33, 34, 35, 47, 48, and 59.
