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

候选待 Main CI 确认。按[发布测试范围](../RELEASES.md#100)收集候选安装包、自动回归和业务验收。维护者在本节记录该候选的发布结论。

## 签核范围

- 对照上一正式版 `v0.19.0`。受影响的版本改动为 CHANGES-C017 至 C022。
- 检查 macOS arm64 与 Windows x64 候选安装包。Windows 覆盖自动安装和包内服务。
- 作品库沿用格式 4，重验上一正式版作品库。独立设置库升级与回退使用隔离副本。
- 向量版本保持 `0.19.0`。空库的章节和故事卡查找、预制向量下载、自建索引分别验收。
- 使用隔离书库。真实生成按[签核规则](../TESTING.md#环境与数据)单独取得维护者同意，只使用现有 Codex 订阅。

## 证据

测试结果绑定通过 Main CI 的候选提交。安装包须保留工作流链接和两个文件的 SHA-256。发布后核对公开安装包、校验和和 npm 发布结果。
