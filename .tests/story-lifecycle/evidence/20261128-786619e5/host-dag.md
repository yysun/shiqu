# 0.19.0 宿主与队列制作验收 · C070–C075

候选 `786619e5b9c17e879c61871b2bd2587d3abc6b62`。隔离 SQLite、临时媒体及受控提供方。正式 CLI、Reader API 与队列均由候选代码执行。

| 用例 | 观察 |
| --- | --- |
| C070 | `host-work-equivalence.test.mjs`。正式选题准备和已核对本地原文各完成一条四幅故事。每次保存后两条执行路径的 DAG 结果一致，画幅身份归一后图像按字节匹配。 |
| C071 | `host-work-scenarios.test.mjs`。补验用例规定的编号分支逐一通过。提示词按编辑输入重新读取，旧结果在不变输入时复用，横图故障只影响自己的套图。 |
| C072 | `host-dag-revision-parity.test.mjs`。重选、编辑、版间复用、丢图与报告控制对照通过。保留受保护的手改与在途结果，按修订边界重新派发，其余图像可读。 |
| C073 | `host-dag-execution-parity.test.mjs` 与 `production-reader-exit-flows.test.mjs`。重规划、恢复、额度授权、无效回执与 C069 幅数均通过。无效提交不写作品，已发送绘图只结算一次。 |
| C074 | `host-landscape-equivalence.test.mjs`。四幅横图验证每次保存、参考图、导出和单幅替换。替换完成前原套图可打印，其他三幅保留原字节。 |
| C075 | `host-work.test.mjs`、`cli-service.test.mjs`。合法文字与各标准尺寸图像可保存，错误图像、过期工作和跨作品提交被拒。宿主保存移除重叠待领取任务，恢复队列只画缺图。在独立 CLI 进程重放准备结果后仍为暂停待确认。 |

[全量执行](../../../regression/evidence/20261128-786619e5/full.md) · [独立 CLI 回环执行](../../../regression/evidence/20261128-786619e5/assurance.md)
