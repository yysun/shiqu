# 拾趣模型选择复审

## 结论　需要修订

文本和图片两栏的职责清楚。订阅、API 密钥和本地方式各有明确位置，选中状态可通过单选圆点与描边识别。桌面能同时比较两类服务，手机按文本、图片顺序排列。需要修订的是跨区变化的提示和保存结果。在启动覆盖下保存「关闭生成」时，底栏给出相反的确认。重新读取会直接清掉草稿。更换文本后图片可能自动继承，移动端首屏看不见新的图片选择。

本次审查的任务是给新故事选择文本和图片服务，弄清生效配置，完成一次明确的保存。Gemini 订阅仍以接入正式制作为目标，审查依据现有可选项。使用应用内浏览器、`da1e361a` 的模型设置代码、浅色主题和隔离书库。常规样本为本地 `gemma4:e4b`、图片暂未设置、已存合成 Gemini 密钥。覆盖样本在此基础上指定 Gemini 作为启动提供方及合成的文本模型名。桌面为 1280 × 720，手机为 390 × 844，额外抽查 320 × 640。连接使用模拟元数据。实际服务登录、账单、终端和生产队列不在样本中。

## 优先修订

### 主要 · 启动覆盖仍生效，保存回执却说新任务用已保存设置

- **观察**　启动配置固定为 Gemini 时，顶部显示「当前生效配置」为 Gemini，文本区同时选中已保存的本地模型。折叠状态显示覆盖项数量，优先规则需展开才可见。「关闭生成 → 保存设置」后，顶部仍显示 Gemini，并解释移除覆盖后才会生效，底栏却显示「新任务使用已保存的设置。」手机重新打开后看到顶部覆盖说明和「无待保存更改」。冲突回执是在桌面刚保存后观察到的。[覆盖初始](originals/desktop-override.jpg) · [保存前](originals/desktop-override-off-draft.jpg) · [保存后](originals/desktop-override-off-saved.jpg) · [手机重开](originals/mobile-override-off-saved.jpg)
- **原则与影响**　操作、对象和反馈的含义应一致。面向后续任务的回执承诺了顶部已经说明尚未生效的结果。可能使读者误判生成已关闭。覆盖场景可复现，真实用户遇到的频率未知。
- **改法与复测**　已保存值被覆盖时，在提交区域确认「已保存，但当前仍使用启动配置」。以同一套 Gemini 启动覆盖重跑关闭和普通模型保存，核对回执与顶部有效配置一致。

### 主要 · 「重新读取」会无提示覆盖草稿

- **观察**　在桌面把已保存文本模型改为 `audit-draft-model`，出现「未保存的更改」和可用的保存按钮。点击顶部「重新读取」，未出现确认，字段直接回到 `gemma4:e4b`，保存按钮禁用，「放弃更改」消失。底栏已有清楚的显式放弃动作。[读取前](originals/desktop-reload-draft.jpg) · [读取后](originals/desktop-reload-result.jpg)
- **原则与影响**　会丢弃工作内容的动作应事先说明后果并提供可恢复路径。模型文本丢失已复现，用户动机及影响频率未知。
- **改法与复测**　保留重新读取用于版本冲突恢复。表单有草稿时先确认是否放弃，取消应完整保留模型和凭据操作选择。无草稿时直接读取。

### 主要 · 换文本会改变图片草稿，保存附近缺少提示

- **观察**　从已保存的本地文本、图片留空切到 Gemini 文本时，图片草稿自动变成「Gemini · 与文本相同」，显示图片模型及沿用文本密钥。桌面只有文本标题有「已修改」。390 宽的首屏看到图片标题，选中的图片服务需要滚动才看得到，保存已可用。[桌面继承](originals/desktop-gemini-inherited.jpg) · [手机首屏](originals/mobile-gemini-top.jpg) · [手机向下滚动](originals/mobile-gemini-image.jpg)
- **原则与影响**　影响另一配置区的更改应在关联区及提交前可见。图片继承是现有默认行为。容易漏看的是这次继承造成的图片服务及密钥来源变化。Gemini 草稿的图片选择区仅显示 Codex、Gemini、OpenAI，未直接提供保留「暂不设置」的选项。是否增加该选择属于另一个产品决定。此次仅观察草稿，未验证生成或扣量。
- **改法与复测**　按解析后的图片服务及模型判断图片区的「已修改」。如从无图切为继承，把「图片将改用 Gemini，沿用文本密钥」放在保存附近。在 390 宽从本地切到 Gemini，滚动前应能知道文本和图片两个变化。

### 次要 · 首次选 Claude API 缺少必填模型 ID 的入口提示

- **观察**　首次选 Claude API 时，「文本模型」是必填空字段，原图无示例、必填标志或模型查找入口。密钥状态、「输入密钥」操作和新的密码字段相邻。在 390 宽提交空草稿，浏览器原生校验将焦点移回文本模型，DOM 的提示是当前浏览器语言下的通用必填提示，应用内没有给出模型 ID 的查找说明。[桌面空字段](originals/desktop-claude-empty.jpg) · [手机密钥表单](originals/mobile-claude-key.jpg) · [手机提交空草稿](originals/mobile-claude-required.jpg)
- **原则与影响**　必填字段应说明接受的数据和获取方式。读者可能需要离开设置页查找支持的模型 ID。观察证实字段的初始呈现，未测首次用户填写时间。
- **改法与复测**　把标签写成「文本模型 ID（必填）」并就近给出查找来源。用从未配置 Claude 的隔离设置复测，让使用者提交前能定位一个受支持的模型 ID。

## 组件验证

| 位置 | 检查与结果 | 证据 |
| --- | --- | --- |
| 两层提供方分组 | 通过。桌面并列区边界明确，390 窄屏顺序与任务一致。订阅组目前显示 Codex，Gemini 和 Claude API 位于使用密钥的组 | [桌面](originals/desktop-local.jpg) · [手机](originals/mobile-local.jpg) |
| 单选与默认项 | 通过。圆点、描边和浅色底共同表达选中。键盘方向键从 Codex 切到 Gemini 后文本组只有一个选中项。联动状态提示不足，见第三项 | [桌面继承](originals/desktop-gemini-inherited.jpg) · 应用内浏览器键盘走查 |
| 字段、密钥和可读性 | 部分通过。Base URL 和文本模型按桌面并排、手机全宽排列。密钥状态、操作与输入相邻。Claude 必填模型缺少引导，见第四项。390 下 Claude API 两行仍可读 | [桌面本地](originals/desktop-local.jpg) · [手机本地](originals/mobile-local.jpg) · [手机密钥](originals/mobile-claude-key.jpg) |
| 顶部诊断和反馈 | 连接结果的局部反馈通过。成功说明仅检查元数据或登录，失败说明找不到模型并指向模型 ID 和权限。重新读取保护和覆盖回执失败，详见前两项 | [连接成功](originals/desktop-connection-pass.jpg) · [连接失败](originals/desktop-connection-error.jpg) · [启动覆盖展开](originals/desktop-override-expanded.jpg) |
| 关闭生成和恢复 | 常规状态通过。待保存时说明关闭范围，保存后出现「生成已关闭」并给出恢复动作。覆盖时回执失败，见第一项 | [手机待保存](originals/mobile-generation-off-draft.jpg) · [手机已关闭](originals/mobile-generation-off.jpg) |
| 窄屏、工具和提交栏 | 390 窄屏的标题和保存栏在长表单滚动时仍可见。320 抽查经现场 DOM 测得内容区可视宽度和滚动宽度均为 318 CSS px，三项顶部工具高度各 44 CSS px。关闭生成换到第二行，模型字段和图片区需向下滚动 | [390 手机](originals/mobile-local.jpg) · [手机滚动位置](originals/mobile-gemini-image.jpg) · [320 手机](originals/mobile-320.jpg) |
| 对比度与平台 | 可见选中和错误有文字或形状支持。深色主题、放大、浏览器软键盘、屏幕阅读器、全页对比度、Windows 禁用态和手机连接错误布局未经验证 | [桌面所见状态](originals/desktop-gemini-inherited.jpg) · [错误反馈](originals/desktop-connection-error.jpg) |

## 原图说明

上表保留各状态的完整视口。首屏图停在滚动起点。`mobile-gemini-image` 和 Claude 密钥图对齐的是字段或控制区的语义位置，滚动位置随编辑操作变化。读取前后是同一隔离草稿的一次动作。覆盖展开状态显示合成的启动变量名。没有真实密钥或账户信息。

审查采用 UXPeak Playbook 的邻近关系、信息优先级、选项分组、清晰度、响应式与错误恢复原则。主审查看了原版的邻近和信息优先级图示。独立复核先逐张检查首批 19 张原图及相关原版图示，随后核对草稿中的分级、证据和用词，并复看新增的空模型提交截图。空模型提交复测由主审执行。结论来自界面观察和专家走查。实际用户误操作频率未知。

## 已保存的修复证据

2026-11-29。四处修复已写入，在应用内浏览器用隔离书库和合成设置完成以下定向走查。维护者指示暂停后续界面测试。两家订阅接入后再做合并验收并更新前后对比 PDF。

| 修复 | 暂停前已核对的行为与原图 |
| --- | --- |
| 启动覆盖回执 | 普通保存提示「启动覆盖项仍优先」。关闭生成时确认已保存，顶部仍显示当前启动配置。正常关闭仍确认已关闭。 [覆盖关闭](after/desktop-override-off-saved.jpg) · [手机重开](after/mobile-override-off-saved.jpg) · [常规关闭](after/desktop-off-saved.jpg) |
| 草稿重新读取 | 启动浏览器原生确认。取消后保留模型和未保存标记。确认后恢复已保存值，保存按钮禁用。干净表单直接读取。 [草稿](after/desktop-reload-draft.jpg) · [取消](after/desktop-reload-cancel.jpg) · [确认](after/desktop-reload-confirm.jpg) |
| 图片联动 | 本地文本切到 Gemini 时，390 宽首屏的提交栏提示沿用文本密钥。图片区同步显示「已修改」。320 宽的提交栏与表单无横向溢出，提示及保存都在首屏。已有独立 Codex 图片且选择保持时不出现联动提示。 [390 首屏](after/mobile-gemini-top.jpg) · [图片区](after/mobile-gemini-image.jpg) · [320 首屏](after/mobile-320-gemini.jpg) |
| Claude API 模型 ID | 正式标签标明必填，字段说明与官方模型列表可直接读取。390 宽空值提交仍聚焦模型 ID。 [桌面](after/desktop-claude-empty.jpg) · [手机初始](after/mobile-claude-empty.jpg) · [密钥表单](after/mobile-claude-key.jpg) · [空值提交](after/mobile-claude-required.jpg) |
