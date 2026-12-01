---
schema: test-manager/suite/v1
suite: release-1-0
title: 1.0.0 签核
risk: HIGH
state: ACTIVE
owner: Yiyi Sun
planned_start: UNPLANNED
planned_end: UNPLANNED
---

# 拾趣 1.0.0 发布签核

## 签核记录

候选 `59f9e4b4fc64933c46367ff82f4636fac3fff923` 已通过 [Main CI](https://github.com/yysun/shiqu/actions/runs/46670879856)。按[发布测试范围](../RELEASES.md#100)收集候选安装包、自动回归和业务验收。

| 项目 | 当前状态 |
| --- | --- |
| 待执行 | 28 项范围中 24 项待执行，涵盖候选安装包及包内冒烟、macOS 核心使用路径、格式 4 书库桌面实测、版本改动和受影响的制作流程。启动候选安装包工作流及一篇真实短篇制作待维护者同意。 |
| 可选向量 | `classics-v0.19.0` 草稿的两项附件已在候选上核验。资源发布待单独批准，公开下载分支待测。[向量核验](https://github.com/yysun/shiqu/actions/runs/46671070754) |
| 自动回归 | REGRESSION-C001 至 C004 通过。首次保障检查因临时端口被占用未通过，候选单独重跑后通过。[运行记录](../regression/RUNS.md) |
| 候选准备 | 本地安装 npm 包通过，上一正式版隔离样本的三篇故事经新旧 CLI 读回一致。[候选准备证据](evidence/20261201-59f9e4b4/preparation.md) |

维护者在本节记录该候选的发布结论。

## 签核范围

- 对照上一正式版 `v0.19.0`。受影响的版本改动为 CHANGES-C017 至 C022。
- 检查 macOS arm64 与 Windows x64 候选安装包。Windows 覆盖自动安装和包内服务。
- 作品库沿用格式 4，重验上一正式版作品库。独立设置库升级与回退使用隔离副本。
- 向量版本保持 `0.19.0`。空库的章节和故事卡查找、预制向量下载、自建索引分别验收。
- 使用隔离书库。真实生成按[签核规则](../TESTING.md#环境与数据)单独取得维护者同意，只使用现有 Codex 订阅。

## 证据

测试结果绑定通过 Main CI 的候选提交。安装包须保留工作流链接和两个文件的 SHA-256。发布后核对公开安装包、校验和和 npm 发布结果。
