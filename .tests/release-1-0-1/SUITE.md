---
schema: test-manager/suite/v1
suite: release-1-0-1
title: 1.0.1 签核
risk: HIGH
state: ACTIVE
owner: Yiyi Sun
planned_start: UNPLANNED
planned_end: UNPLANNED
---

# 拾趣 1.0.1 发布签核

## 签核记录

候选 `7206d6622f8a6b18b8176cd549cab8d75ac33832` 已通过 [Main CI](https://github.com/yysun/shiqu/actions/runs/49590397850)。[候选安装包](https://github.com/yysun/shiqu/actions/runs/49591756013)由同一提交手动构建。[签核范围](../RELEASES.md#101)对照 `v1.0.0` 的提交和用户指南整理。

| 项目 | 当前状态 |
| --- | --- |
| 失败 | 当前无失败。保障检查首次 [CLI 超时](../regression/evidence/20261215-7206d662/assurance-timeout.md)，第二次[缺少运行时](../regression/evidence/20261215-7206d662/assurance-runtime.md)，准备资源后[完整复测通过](../regression/evidence/20261215-7206d662/assurance.md)。 |
| 阻塞 | 24 项均已登记，17 项通过，7 项阻塞，其中 6 项 P0、1 项 P1。维护者要求不做真实生成。SMOKE-C003 缺少真实短篇，C004 至 C009 依次缺少暂停恢复、阅读、改配文、导出、删除撤销和重启所需的作品或前序结果。[逐项缺口](../smoke/evidence/20261215-7206d662/native-smoke.md) |
| 维护者决定 | Yiyi Sun 已明确放行 SMOKE-C003 至 C009 并要求发布 1.0.1。仅适用于本候选，保留原有阻塞记录。[逐项放行与影响](../RELEASES.md#101) |
| 未执行分支 | Windows 人工控制台交互、格式迁移与回退不在本次签核范围。完整回归有 3 项旧夹具条件跳过，保障检查跳过 1 项 Windows 专项。候选安装包的 Windows 自动检查通过。 |
| 残余风险 | 受控回执不能证明真实服务能完成整篇、暂停和重启。启动测试夹具曾遗留子进程，每次已核对并清理。并发轮询的信号监听器数量警告复测后计数归零。原生控制台保留状态转录，截图只在交互记录中可见。 |

**请维护者抽查 STORY-LIFECYCLE-C005（P0）。** 从已通过的 13 项 P0 中随机抽取。打开重选后取消，原版应保持不变。将《庄子·齊物論》第 29–30 段替换为第 68–69 段，确认制作后书架仍只有一张卡片，新版三幅均更新，历史可打开原版。[重选前后及步骤](../story-lifecycle/evidence/20261215-7206d662/reader.md)

| 通过项 | 证据 |
| --- | --- |
| 5 项回归 | 发布检查 15 项、完整回归 851 项、保障 352 项与原生 31 项、受控模型 504 项通过。macOS arm64 和 Windows x64 包均核对构件摘要及安装包 SHA-256。[运行记录](../regression/RUNS.md) · [安装包](../regression/evidence/20261215-7206d662/desktop-builds.md) · [本地 npm 包](../regression/evidence/20261215-7206d662/release-check.md) |
| 2 项原生冒烟 | 候选启动，空书架可读。Codex 设置保留，包内桌面服务只读连接检查成功。[运行证据](../smoke/evidence/20261215-7206d662/native-smoke.md) |
| 1 项上一版兼容 | 1.0.0 三篇作品、六张图片和暂停状态保持。桌面先启动时 1.0.1 CLI 读取同一书架，两次查询复用同一进程。[核对记录](../upgrade/evidence/20261215-7206d662/open-previous.md) |
| 5 项版本改动 | [同库并发、桌面接入、审片和开场](../changes/evidence/20261215-7206d662/service.md) · [主题收起与更换](../changes/evidence/20261215-7206d662/themes.md) |
| 4 项制作流程 | [受控暂停、重选、旧结果隔离](../story-lifecycle/evidence/20261215-7206d662/reader.md) · [宿主提交和队列恢复](../story-lifecycle/evidence/20261215-7206d662/host.md) |

## 维护者决定

2026-12-15T17:45:02Z，代录维护者 Yiyi Sun 在会话中对候选 `7206d662` 的原话。

> Yes, waive the seven remaining smoke checks and release 1.0.1

本轮按维护者要求不做真实生成，七项放行只适用于该候选，不延续到下一版本。

## 公开发布

[标签 v1.0.1](https://github.com/yysun/shiqu/releases/tag/v1.0.1) 指向候选 `7206d6622f8a6b18b8176cd549cab8d75ac33832`。2026-12-15 已核对 macOS arm64、Windows x64 和 npm 的公开下载。[工作流与校验值](evidence/20261215-v1.0.1/published.md)
