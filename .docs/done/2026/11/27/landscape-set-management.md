# 横图制作、套图管理与打印交付

## 变更

- 首次制作和另绘横图都从画风弹窗确认。每套保存自己的画风和进度，横图与竖图独立。打印缺图时可直接进入制作。
- 制作步骤直接列出套图，画风、进度和操作同行。已完成及已收尾的未完成套图可按套确认删除，正在运行的任务受到保护。
- 横版与 Letter 双面 PDF 可指定套图，包括历史套图和未完成试印稿。制作和打印选择均省去时间戳，同画风多套按现存顺序编号。

## 验证

- 最终共享检出按整条横图改动的路径选择 60 个测试文件，717 项通过、3 项按条件跳过、0 失败。macOS 原生 27 项、类型检查和 lint 通过。三项跳过覆盖旧版书库回退或兼容夹具。
- 浏览器复测了同画风暂停和完成套图、行内取消删除、两种 PDF 默认取已完成套图、切换零幅试印，以及短屏画风弹窗的可滚动卡片、确认与焦点返回。普通三行在 320、390 和 1280 CSS px 宽度下实测间距约 28 CSS px。 [套图列表](https://github.com/yysun/shiqu/blob/73d6a18149c351155945d302c2aad2e981de7117/.docs/reviews/2026/11/27/landscape-generation-audit/final/mobile-same-style.jpg) · [Letter 试印](https://github.com/yysun/shiqu/blob/73d6a18149c351155945d302c2aad2e981de7117/.docs/reviews/2026/11/27/landscape-generation-audit/final/mobile-letter-draft.jpg) · [320 × 480 弹窗](https://github.com/yysun/shiqu/blob/73d6a18149c351155945d302c2aad2e981de7117/.docs/reviews/2026/11/27/landscape-generation-audit/final/mobile-short-style.jpg) · [最终浏览器记录](https://github.com/yysun/shiqu/blob/73d6a18149c351155945d302c2aad2e981de7117/.docs/reviews/2026/11/27/landscape-generation-audit/final/checks.json)
- 早期独立复测覆盖竖图重绘后横图保持可选、历史稿件与选中套图精确匹配、暂停未完成套图的实际 Letter PDF 拼版，以及完成套图删除和在途保护。 [横图套图与试印记录](landscape-print-editions.md) · [打印入口审核](https://github.com/yysun/shiqu/blob/73d6a18149c351155945d302c2aad2e981de7117/.docs/reviews/2026/11/27/export-audit/README.md) · [横图界面审核](https://github.com/yysun/shiqu/blob/73d6a18149c351155945d302c2aad2e981de7117/.docs/reviews/2026/11/27/landscape-generation-audit/README.md)

## 备注

- 整条横图交付以 `4e1d1af2` 为组合基准。里程碑依次为 `b8337d5d`（打印缺图恢复）、`4c3776fc`（独立画风、套图和试印）、`b2ebc7a3`（历史状态兼容）、`f0786ebe`、`abf09d74`（复核记录）及 `014b48b5`（套图直列与删除）。本次交付提交包含后续画风弹窗、套图布局及导出选项的收尾。
- 套图编号取当前同画风套图的顺序，生产、删除和打印继续使用套图 ID。兼容原有书库数据格式。

## 最终独立验收

VR passed: all acceptance criteria complete

- 复用已通过的精确删除、队列保护、回执保留、早期版本路由和历史稿件试印证据。最终差异未触及这些后端规则。
- 桌面侧栏和窄屏直接显示套图。画风靠左加粗，状态和幅数紧随其后，生成进度只出现一次。普通行共用间距，套图之间无分隔线。操作靠右，空间不足时整组换行。
- 制作列表和两个 PDF 下拉均省去时间戳。应用内浏览器在两个导出入口分别从完整水彩第 1 套切换到暂停水彩第 2 套。独立测试使用三套完整横图，通过两个正式导出接口核对每个选中 ID 返回对应画面。删除较早的水彩套图后，余下唯一的水彩套图取消编号。暂停的 0/4 套图保留四个画幅位置和配文，试印使用文字封面。
- 首次制作和另绘共用 15 张画风卡片。390 × 844 同屏可见已选与确认，320 × 480 只滚动卡片区。按 Escape 关闭画风弹窗后，原导出面板保留，焦点回到「开始制作横图」。既有浏览器证据确认提交后新套图进入生成。
- 范围影响测试 717 项通过、3 项跳过、0 项失败。浏览器和独立 API 验证均使用隔离书库和受控绘图。最终界面复测到导出选择和确认，未重新下载 PDF，也未验证真实模型成图、实体手机、屏幕阅读器或实体打印。

CR passed: no major findings

VR risk: non-low — 删除涉及持久化数据、队列和跨版本打印选择。

VR review round: 2; reviewer: reused.
