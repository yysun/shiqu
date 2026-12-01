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
| 失败、阻塞、待放行、未执行 | 签核范围内均无，28 项全部通过。首次保障检查遇到临时端口占用，候选单独重跑通过。[运行记录](../regression/RUNS.md) |
| 范围外分支 | Windows x64 人工控制台交互，以及作品库格式 1 至 3 的迁移与迁移后回退。旧作品库沿用格式 4。完整检查报告 3 个旧夹具条件跳过，保障检查报告 1 个 Windows 平台条件跳过。[发布范围](../RELEASES.md#100) |
| 残余风险 | 真实生成只验收了一篇五幅短篇。新增文字服务以受控回执验证，实际模型权限与额度取决于服务账户。旧版读取新增提供方配置须恢复已校验的设置备份。 |

**请维护者抽查 SMOKE-C009（P0）。** 从候选原生应用退出并重新打开后，核对控制台仍使用签核书库和 Codex 文字、图片配置。书架打开《朝三暮四》时回到第 3 幅，显示修订后的配文。重启前后生产任务保持 12 个。[原生冒烟证据](../smoke/evidence/20261201-59f9e4b4/native-smoke.md)

| 通过项 | 证据 |
| --- | --- |
| 5 项回归 | 发布检查、完整测试、保障测试、模型测试、macOS arm64 和 Windows x64 候选包。Windows 安装、包内服务和卸载通过。[运行记录](../regression/RUNS.md) · [安装包与校验和](../regression/evidence/20261201-59f9e4b4/desktop-builds.md) |
| 9 项 macOS 冒烟 | 用真实 Codex 订阅制作五幅《朝三暮四》，验证暂停恢复、阅读、改单幅配文并沿用五图、ZIP 与竖版 PDF 导出、删除撤销和重启。[冒烟证据](../smoke/evidence/20261201-59f9e4b4/native-smoke.md) |
| 1 项上一版书库兼容 | 0.19.0 隔离副本的三篇作品在原生候选中打开，图片、版本、阅读位置和暂停任务保持。[旧库证据](../upgrade/evidence/20261201-59f9e4b4/open-previous.md) |
| 6 项改动与 7 项制作流程回归 | 共享设置迁移及回退、服务配置、古典资源与查找、自带原文、准备确认、设置快照及宿主交接。[改动用例](../changes/RUNS.md) · [制作流程](../story-lifecycle/RUNS.md) |
| 可选预制向量 | 已按维护者同意发布 `classics-v0.19.0`。通过公开下载、1.0.0 原生安装、实际语义检索和自建索引验证。书库资源版本独立于应用版本。[向量发布](https://github.com/yysun/shiqu/releases/tag/classics-v0.19.0) · [候选验收](../changes/evidence/20261201-59f9e4b4/controlled.md) |

### 结论

维护者 Yiyi Sun 在会话中明确回复「批准发布，请帮我签核，然后打标发布」。按维护者请求代录，批准仅适用于候选 `59f9e4b4fc64933c46367ff82f4636fac3fff923`。

| 项目 | 值 |
| --- | --- |
| 结论 | 签发 |
| 决定人 | Yiyi Sun |
| 日期 | 2026-12-01 |
| 标签 | [`v1.0.0`](https://github.com/yysun/shiqu/releases/tag/v1.0.0) |

## 签核范围

- 对照上一正式版 `v0.19.0`。受影响的版本改动为 CHANGES-C017 至 C022。
- 检查 macOS arm64 与 Windows x64 候选安装包。Windows 覆盖自动安装和包内服务。
- 作品库沿用格式 4，重验上一正式版作品库。独立设置库升级与回退使用隔离副本。
- 向量版本保持 `0.19.0`。空库的章节和故事卡查找、预制向量下载、自建索引分别验收。
- 使用隔离书库。真实生成按[签核规则](../TESTING.md#环境与数据)单独取得维护者同意，只使用现有 Codex 订阅。

## 证据

测试结果绑定通过 Main CI 的候选提交。[发布后核对](evidence/20261201-v1.0.0/published.md)记录公开安装包的 SHA-256 和 npm 发布结果。
