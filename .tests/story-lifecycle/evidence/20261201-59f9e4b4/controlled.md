# 1.0.0 受控制作路径

候选 `59f9e4b4fc64933c46367ff82f4636fac3fff923`。使用本地 1.0.0 npm 包中的同版阅读器、生产 SQLite 和协调器，在 ChatGPT 应用内浏览器测试。模型回执使用仓库隔离夹具，图片为合成样本，实际生成调用数为 0。会话与任务通过只读接口核对。

- **C001**。从《庄子》齊物論选「狙公给猴子分橡果」。刷新后仍有同一原文范围及制作设置，可见「开始制作」，分镜待进行，成图为 0。点击后完成 3 幅分镜、全篇审核和 3 幅绘图。第一版 `826d0ef0` 能从阅读入口打开，图片加载。受控分镜的名称取自夹具。 [待确认](controlled-before.jpg) · [制作完成](controlled-completed.jpg)
- **C005**。完成后打开并取消替换，仍是原版、原文与已保存的三幅图。再次选「罔两见影子时坐时起、行止不定」提交后，来源为第 68–69 段，等待显式确认，完成后书架只有一张第 2 版卡片。新旧版本各自派发并保存 3 个绘图任务和 3 个不同的图像路径。原版可打开，原文仍为第 29–30 段。 [取消](controlled-cancelled.jpg) · [替换后待确认](controlled-replaced-before.jpg) · [新版完成](controlled-replaced-complete.jpg) · [唯一卡片](controlled-replaced-shelf.jpg) · [原版原文](controlled-history-source.jpg) · [只读记录](controlled-state.json)
- **C039 · DAG 3、6、8**。`story-requirements` 验证只改验收时重审且 0 重绘。候选全量中的 `host-dag-revision-parity` 和 `host-work-scenarios` 在旧审核和首批分镜挂起时比较修订出入。晚到旧审核不能批准新版。改画风与验收时复用开头的叙事台词和分镜，更新描述与审核；改变制作要求后按新范围更新梗概并重新生成一份提纲。相关用例在全量报告的 DAG 6、8 项中通过。[全量报告](../../../regression/evidence/20261201-59f9e4b4/full.md)
- **C052 · DAG 22、23**。`production-dag-provider-snapshot` 检查已记录图像服务与模型独立于全局设置。`production-dag-scenarios` 核对图像快照、后续文字请求使用新设置、应用当前设置后才续画、保留已有图片。`production-dag-engine` 的 scenario 23 改变模板后检查产物仍有效且没有新工作。[全量报告](../../../regression/evidence/20261201-59f9e4b4/full.md)
- **C075**。独立执行 `host-work` 与 `cli-service`，以正式 CLI 和回环进程核对提交、重放、失效请求、图像校验、交叉横图套图与队列恢复。受控场景验证原有已授权或在途任务保持拒绝宿主，普通重叠待领取任务清理，恢复后只画缺幅。两组均包含于本次 295 项通过的制作流程回归。
- **C037 · DAG 1、7**。浏览器从《管晏列传》第 1–14 段重选「管鲍之交」第 2–4 段，保持待制作确认，制作建议可打开，分镜与图片为 0。`host-work` 的 DAG 1 分支及 `story-generation-state-machine-reselection` 验证旧版暂停控制继承、旧历史可读以及只恢复准备。`reader-intake` 和 `story-flow-control` 挂起旧查找及准备，改变条件再释放旧回执，证明旧条件和晚到内容不能覆盖当前版本，明确确认前禁止绘图。 [整篇原文](controlled-guan-whole.jpg) · [范围已收窄](controlled-guan-bao.jpg)
- **C038 · DAG 2、14**。在待确认的《管晏列传》清空验收要求，关闭编辑并刷新，进入后仍显示「已留空」，分镜和图为 0。`host-work` 的 DAG 1、2 与 DAG 14 和 `story-flow-control` 检验晚到建议不回填明确清空项、保存刷新及重新准备。来源和准备测试验证失败有可辨的重试状态，其后仍须点击「开始制作」。 [已留空](controlled-acceptance-empty.jpg)
