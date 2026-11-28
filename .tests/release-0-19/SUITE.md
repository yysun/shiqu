---
schema: test-manager/suite/v1
suite: release-0-19
title: 0.19 签核
risk: HIGH
state: ACTIVE
owner: Yiyi Sun
planned_start: UNPLANNED
planned_end: UNPLANNED
---

# 拾趣 0.19.0 发布签核

## 签核记录

候选 `786619e5b9c17e879c61871b2bd2587d3abc6b62` 已通过 [Main CI](https://github.com/yysun/shiqu/actions/runs/46181762761)。首个候选 `06ee54c7` 的模型回归发现忙碌书库断言仍查找旧内部错误码。本次改动仅修正测试，并新增拒绝后一份备份文件也未创建的断言。[首个候选的失败记录](../regression/evidence/20261128-06ee54c7/models.md)

| 项目 | 当前状态 |
| --- | --- |
| 候选安装包 | macOS arm64、Windows x64 构建及包内冒烟已通过，两个下载的 SHA-256 已核对。[安装包证据](../regression/evidence/20261128-786619e5/desktop-builds.md) |
| 候选实测 | 25/25 项通过，22 项为 P0。失败、阻塞与未运行均为 0，无待放行项。锁屏后重试已完成原生启动和退出重开。[原生补测](../smoke/evidence/20261128-786619e5/native-console.md) · [浏览器冒烟](../smoke/evidence/20261128-786619e5/remote-browser.md) |
| 发布状态 | GitHub 已公开 macOS arm64 与 Windows x64 安装包，两个下载均通过 SHA-256 校验。npm `latest` 指向 `0.19.0`，公开 tarball 与发布构件逐字节一致。[发布核对](evidence/20261128-v0.19.0/published.md) |
| 条件跳过 | 全量回归有 3 项历史夹具条件跳过，由候选签核范围另行覆盖现行兼容路径。 |
| P0 抽查 | 随机抽中 SMOKE-C003「新建一篇简短故事并完成制作」。请核对空库到五幅成图及唯一书架卡片。[运行证据](../smoke/evidence/20261128-786619e5/remote-browser.md) · [完成截图](../smoke/evidence/20261128-786619e5/smoke-completed.jpg) |

全量回归 835 项通过、3 项历史夹具条件跳过。模型回归 492 项通过。安全、启动与回环 329 项通过，macOS 原生 31 项通过。宿主和队列对照、独立底稿出处、横图更新与继承均在新候选上验证。[自动回归记录](../regression/RUNS.md) · [宿主验证](../story-lifecycle/evidence/20261128-786619e5/host-dag.md)

锁屏期间用同一 DMG 内置服务和隔离书库执行 C002–C008，只真实制作一篇五幅故事。解锁后从原生控制台启动空库完成 C001，重读生成配置，并用该故事书库的独立副本完成 C009。原生退出重开后，书架、版本、配文、阅读位置和配置均保留，无新增生成任务。

### 结论

维护者 Yiyi Sun 在会话中明确回复「签发」，随后要求代录。该决定仅适用于候选 `786619e5b9c17e879c61871b2bd2587d3abc6b62`。

| 项目 | 值 |
| --- | --- |
| 结论 | 签发 |
| 决定人 | Yiyi Sun |
| 日期 | 2026-11-28 |
| 标签 | [`v0.19.0`](https://github.com/yysun/shiqu/releases/tag/v0.19.0) |

## 签核范围

- [发布测试范围](../RELEASES.md#0190)覆盖候选安装包、自动回归、上一正式版书库、宿主制作和横图功能。
- [版本改动](../changes/SUITE.md#版本归属)为 CHANGES-C013 至 C016。已有宿主开发验证留在原运行记录。候选验证按精确提交重新登记。
- 只使用隔离书库。真实冒烟仅使用维护者同意的一篇简短作品及现有 Codex 订阅。

## 残余风险

- 0.18.0 可读独立底稿的正文与成图，但可能误报制作状态，导出也可能省略新增出处。编辑和导出独立底稿使用 0.19.0 或更新版本。
- 宿主生成保留试验标记。按工作项保存与恢复队列以受控回执验证。
- 真实短篇的自动改编说明仍写「全篇六幅」，实际是五幅。阅读、分镜、成图和导出均按实际五幅工作。[远程冒烟](../smoke/evidence/20261128-786619e5/remote-browser.md)
- 原生目录锁断言在补充源码检查中曾失败一次，随后定向与整组复跑通过。[保障检查](../regression/evidence/20261128-786619e5/assurance.md)
- Windows 验证安装和包内运行时。横图检查覆盖导出文件，实体打印不在范围内。

## 证据

按 [测试规则](../TESTING.md#候选构建)保留候选提交、安装包校验值、实测结果及发布后核对。
