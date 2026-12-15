---
schema: test-manager/releases/v1
---

# Releases

## 1.0.1

- Candidate: 7206d6622f8a6b18b8176cd549cab8d75ac33832
- Decision owner: Yiyi Sun
- Decision: GO
- Decided at: 2026-12-15T17:45:02Z
- Sign-off record: [1.0.1 签核记录](release-1-0-1/SUITE.md#签核记录)

### Scope

| Target | Scope | Reason |
| --- | --- | --- |
| smoke | IN | 保留 macOS 原生启动和真实制作的验收要求。维护者本轮要求不调用真实生成服务，缺口单列。 |
| SMOKE-C010 | OUT | 沿用 1.0.0 的 Windows x64 自动安装、包内服务和卸载范围，由 REGRESSION-C005 验证。 |
| regression | IN | 同库调度及审核调用有改动，包含受控模型回归。 |
| UPGRADE-C001 | IN | 以前一版隔离书库副本验证兼容。 |
| UPGRADE-C002 | OUT | 作品库格式 4、迁移 0028 均未变化。 |
| UPGRADE-C003 | OUT | 无新增迁移或回退步骤。 |
| CHANGES-C023 | IN | 多个 CLI 会话在同一书库制作不同故事。 |
| CHANGES-C024 | IN | 制作中接入桌面阅读器。 |
| CHANGES-C025 | IN | 查找主题的收起、展开和勾选保留。 |
| CHANGES-C026 | IN | 替换选题后审片依据。 |
| CHANGES-C027 | IN | 首批分镜的开场指令。 |
| STORY-LIFECYCLE-C003 | IN | 调度变化后暂停和恢复仍遵守检查点。 |
| STORY-LIFECYCLE-C005 | IN | 选题表单变化后重验取消与提交。 |
| STORY-LIFECYCLE-C037 | IN | 旧选题和新原文在重新确认前后保持隔离。 |
| STORY-LIFECYCLE-C075 | IN | CLI 服务复用时验证宿主提交、重放与队列恢复。 |

### Waivers

| Case ID | Reason | Impact | Expiry | Decision owner |
| --- | --- | --- | --- | --- |
| SMOKE-C003 | 维护者要求本轮不调用真实生成服务并明确放行 | 未验收真实短篇制作 | 仅限 1.0.1 候选 7206d662 | Yiyi Sun |
| SMOKE-C004 | 维护者要求本轮不调用真实生成服务并明确放行 | 未验证真实绘图期间暂停和恢复 | 仅限 1.0.1 候选 7206d662 | Yiyi Sun |
| SMOKE-C005 | 维护者要求本轮不调用真实生成服务并明确放行 | 未逐幅读取本轮真实成品 | 仅限 1.0.1 候选 7206d662 | Yiyi Sun |
| SMOKE-C006 | 维护者要求本轮不调用真实生成服务并明确放行 | 未在本轮真实成品上改配文并重审 | 仅限 1.0.1 候选 7206d662 | Yiyi Sun |
| SMOKE-C007 | 维护者要求本轮不调用真实生成服务并明确放行 | 未导出本轮真实修订版的 ZIP 和 PDF | 仅限 1.0.1 候选 7206d662 | Yiyi Sun |
| SMOKE-C008 | 维护者要求本轮不调用真实生成服务并明确放行 | 未对本轮真实作品删除并撤销 | 仅限 1.0.1 候选 7206d662 | Yiyi Sun |
| SMOKE-C009 | 维护者要求本轮不调用真实生成服务并明确放行 | 未重启验证本轮真实作品和设置 | 仅限 1.0.1 候选 7206d662 | Yiyi Sun |

### Residual risk

- 本轮不调用真实生成服务，受控回执无法证明真实服务可用、产出质量或完整制作耗时。
- 同版本客户端、同一书库和兼容的生成环境才能复用服务。旧版服务在运行时需先完成原任务。

## 1.0.0

- Candidate: 59f9e4b4fc64933c46367ff82f4636fac3fff923
- Decision owner: Yiyi Sun
- Decision: GO
- Decided at: 2026-12-01T16:10:05Z
- Sign-off record: [1.0.0 签核记录](release-1-0/SUITE.md#签核记录)

### Scope

| Target | Scope | Reason |
| --- | --- | --- |
| smoke | IN | 候选安装包上的核心使用路径 |
| SMOKE-C010 | OUT | Windows x64 安装和包内服务纳入 REGRESSION-C005，沿用 0.19.0 的 Windows 范围 |
| regression | IN | 候选涉及模型、CLI、原生设置、书库资源与选题流程，执行全部回归关卡 |
| UPGRADE-C001 | IN | 验证上一正式版格式 4 的作品库仍可打开 |
| UPGRADE-C002 | OUT | 作品库格式和迁移保持为 4 和 0028，独立设置库迁移由 CHANGES-C017 覆盖 |
| UPGRADE-C003 | OUT | 作品库没有新增迁移，独立设置库回退由 CHANGES-C017 覆盖 |
| CHANGES-C017 | IN | 共享设置迁移、备份、回退和 CLI 首次配置 |
| CHANGES-C018 | IN | 新文字服务、暂不绘图和后续补图 |
| CHANGES-C019 | IN | 随包古典数据、可选预制向量及自建 |
| CHANGES-C020 | IN | 三种查找方式与来源核对 |
| CHANGES-C021 | IN | 按批继续查找、暂停和恢复 |
| CHANGES-C022 | IN | 粘贴原文后手动确认制作 |
| STORY-LIFECYCLE-C001 | IN | 选题和来源检查变更后重验准备与确认 |
| STORY-LIFECYCLE-C005 | IN | 共享选题表单变更后重验取消与提交 |
| STORY-LIFECYCLE-C037 | IN | 重选时隔离旧结果并重新确认 |
| STORY-LIFECYCLE-C038 | IN | 选题来源变化后重验确认前编辑及重新准备 |
| STORY-LIFECYCLE-C039 | IN | 共享模型设置变更后重验在途工作不受更新影响 |
| STORY-LIFECYCLE-C052 | IN | 新服务设置对旧作品及已保存图片配置的影响 |
| STORY-LIFECYCLE-C075 | IN | 模型快照和底稿接口变更后重验宿主提交与队列恢复 |

### Waivers

| Case ID | Reason | Impact | Expiry | Decision owner |
| --- | --- | --- | --- | --- |

### Residual risk

- 新增文字服务的契约和制作验证使用受控回执，实际可用模型、权限及配额随服务账户而变。
- 旧版读取新增提供方设置需要恢复经校验的设置备份。作品库继续使用格式 4。
- Windows 覆盖安装和包内服务，人工控制台交互沿用上一版范围。

## 0.19.0

- Candidate: 786619e5b9c17e879c61871b2bd2587d3abc6b62
- Decision owner: Yiyi Sun
- Decision: GO
- Decided at: 2026-11-28T20:28:09Z
- Sign-off record: [0.19.0 签核记录](release-0-19/SUITE.md#签核记录)

### Scope

| Target | Scope | Reason |
| --- | --- | --- |
| smoke | IN | 用候选安装包验证核心使用路径 |
| SMOKE-C010 | OUT | Windows x64 安装程序和包内服务由 REGRESSION-C005 验证。Windows 控制台人工交互未纳入本版范围 |
| regression | IN | 候选代码涉及制作、CLI 与桌面发布，执行全部回归关卡 |
| UPGRADE-C001 | IN | 验证上一正式版的格式 4 书库仍可打开 |
| UPGRADE-C002 | OUT | 书库格式和迁移保持为 4 和 0028 |
| UPGRADE-C003 | OUT | 本版不存在需要回退的数据库迁移 |
| CHANGES-C013 | IN | 单幅横图更新和修订继承 |
| CHANGES-C014 | IN | 书架横图浏览、缺图试印和导出 |
| CHANGES-C015 | IN | 宿主接手与恢复队列 |
| CHANGES-C016 | IN | 独立底稿及导出出处 |
| STORY-LIFECYCLE-C070 | IN | 竖图制作与队列逐步保存等价 |
| STORY-LIFECYCLE-C071 | IN | 宿主正式入口覆盖补验编号 |
| STORY-LIFECYCLE-C072 | IN | 修订与结果沿用的宿主和队列对照 |
| STORY-LIFECYCLE-C073 | IN | 制作、暂停和故障恢复的对照 |
| STORY-LIFECYCLE-C074 | IN | 横图发起、逐幅保存、替换和导出对照 |
| STORY-LIFECYCLE-C075 | IN | 宿主提交边界、回环 CLI 和队列接续 |

### Waivers

| Case ID | Reason | Impact | Expiry | Decision owner |
| --- | --- | --- | --- | --- |

### Residual risk

- 故事文档格式仍为 4。旧版读取独立底稿时缺少对应的制作控制和新增出处导出。
- 宿主生成仍为试验功能。Windows 控制台人工交互和实体打印未纳入签核范围。
- 真实短篇在修订后共有五幅，生成的改编说明仍写六幅。读者画幅、分镜与导出均为五幅。原生目录锁断言在补充源码检查中曾偶发失败，定向与整组复跑通过。

## 0.18.0

- Candidate: 73d6a18149c351155945d302c2aad2e981de7117
- Decision owner: Yiyi Sun
- Decision: GO
- Decided at: 2026-11-28T04:38:51Z
- Sign-off record: [0.18.0 签核记录](release-0-18/SUITE.md#签核记录)

### Scope

| Target | Scope | Reason |
| --- | --- | --- |
| smoke | OUT | 核心路径已在 `676a5335` 验证。维护者要求本轮沿用已有结果 |
| SMOKE-C010 | OUT | 维护者指定在 GitHub Actions 验证 Windows x64 安装和运行时，由 REGRESSION-C005 记录 |
| regression | OUT | 逐项列出新候选必跑关卡，沿用与本次改动无关的历史验收 |
| REGRESSION-C001 | IN | 新候选包含生产调度、CLI 和原生桌面变更，执行发布门禁 |
| REGRESSION-C002 | IN | 新候选执行正式回归关卡，复用同一次运行的横图和备份清理结果 |
| REGRESSION-C003 | IN | 新候选执行启动、同库进程、loopback 和原生必跑关卡，同时取共享服务与在线备份结果 |
| REGRESSION-C004 | OUT | 沿用初始候选模型契约验证。此次派发授权及取消由 REGRESSION-C002、REGRESSION-C003 的受控模型场景验证 |
| REGRESSION-C005 | IN | 为冻结候选构建 macOS arm64 和 Windows x64 安装包，记录工作流自带的安装与运行时冒烟 |
| UPGRADE-C001 | OUT | 0.17.0 书库已在上一候选验证，本次差异未涉及书库 |
| UPGRADE-C002 | OUT | 书库格式和迁移未变 |
| UPGRADE-C003 | OUT | 书库格式和迁移未变 |
| CHANGES-C001 | OUT | 联网、断网和恢复联网已在 `2ca9d691` 独立通过，更新检查代码未变 |
| CHANGES-C002 | OUT | 上一候选已验证保存为新版后从所属步骤继续 |
| CHANGES-C003 | OUT | 上一候选已验证成图影响预览与画风转换 |
| CHANGES-C004 | OUT | 上一候选已验证未保存分镜与合并草稿保护 |
| CHANGES-C005 | OUT | 上一候选已验证首次预计幅数、实际幅数与刷新边界 |
| CHANGES-C006 | OUT | 上一候选已验证按条自动修改和向草稿应用建议 |
| CHANGES-C007 | OUT | 上一候选已验证局部事实问题按出错字段修订 |
| CHANGES-C008 | IN | 共享服务改动触及桌面维护入口，复用本候选回归关卡中的旧备份清理断言及既有内置运行时证据 |
| CHANGES-C009 | IN | CLI 冷启动、共享实例和制作授权为本候选新改动 |
| CHANGES-C010 | IN | 桌面接入、常规停服、强停与重启为本候选新改动 |
| CHANGES-C011 | IN | 横图套图、历史稿件和试印为本候选新改动 |
| CHANGES-C012 | IN | CLI 和桌面在线快照及在途任务拒绝为本候选新改动 |
| STORY-LIFECYCLE-C044 | OUT | 上一候选已验证保存修订的窗口并发与重放 |
| STORY-LIFECYCLE-C045 | OUT | 上一候选已验证各入口统一保存新版后等待继续 |
| STORY-LIFECYCLE-C046 | OUT | 草案中的配文联动画面选项没有现行入口，配文单改与成图复用由 SMOKE-C006 覆盖 |
| STORY-LIFECYCLE-C049 | OUT | 上一候选已验证自动修复仍保护手改内容 |
| STORY-LIFECYCLE-C055 | OUT | 上一候选已验证换画风时转换并保留手改描述 |
| STORY-LIFECYCLE-C057 | OUT | 上一候选已验证结构重编披露影响并正确复用 |
| STORY-LIFECYCLE-C061 | OUT | 上一候选已验证已确认丢图在新版单独处理 |
| STORY-LIFECYCLE-C066 | OUT | 上一候选已验证自动修订按实际出错的字段派发 |
| STORY-LIFECYCLE-C069 | OUT | 上一候选已验证首次估算、实际幅数和准备调用边界 |

### Waivers

| Case ID | Reason | Impact | Expiry | Decision owner |
| --- | --- | --- | --- | --- |

### Residual risk

- 候选比最新正式版新，桌面检查发现更新后自动定位下载入口的分支要等更新的正式版可用才可直接观察。
- 安装包冒烟覆盖一篇简短故事。长篇、多批次与故障恢复由受控模型测试覆盖。
- Windows GitHub Actions 验证安装与运行时。Windows 控制台与书架的人工交互不在本版签核范围内。
- 按维护者要求沿用已完成的验收。原制作、阅读和书库兼容证据来自 `676a5335`，断网检查来自 `2ca9d691`，旧备份内置运行时来自 `9f0e9383`。新候选的受影响行为由本次用例覆盖。各项结果仍绑定实际构建。
- 中断清理结果来自隔离样本和故障注入。此前真实备份的部分清理未留下系统错误码，完整备份保留。
- 横图使用受控绘图和已有浏览器、PDF 证据。真实画风效果及纸张打印未验证。
