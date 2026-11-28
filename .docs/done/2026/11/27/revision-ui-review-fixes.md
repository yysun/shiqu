# 修订流程界面与评审截图修正

## 交付

- 制作时间线用箭头表示「待继续」，主动暂停显示暂停符号。整篇重绘预览只给出一次总数，局部重绘仍列出幅号。自动幅数重编的文案同时交代已有图失效和新幅数待定。实现 `e4fbed88`。
- 在正式应用与隔离书库中验收了三个默认和悬停链接，以及键盘焦点。重建八页指南，附 23 幅新截图与 3 幅补充截图。 [截图与核验](https://github.com/yysun/shiqu/blob/73d6a18149c351155945d302c2aad2e981de7117/.docs/reviews/2026/11/27/revision-pdf-ui-audit.md#retaken-screenshot-set) · [PDF](https://github.com/yysun/shiqu/blob/73d6a18149c351155945d302c2aad2e981de7117/.docs/reviews/2026/11/27/%E6%8B%BE%E8%B6%A3%E4%BF%AE%E8%AE%A2%E6%B5%81%E7%A8%8B-%E6%8C%89%E9%92%AE%E4%B8%8E%E5%AE%9E%E6%B5%8B%E6%88%AA%E5%9B%BE.pdf)

## 复核

CR risk: low — 实现只改变既有状态和服务端预览的呈现。

CR review round: 1; reviewer: not applicable

核对了水平与垂直时间线共用的行、可选横版步骤的默认暂停状态、完整与部分重绘、缺图说明和无预估的退路。修改范围覆盖现有原入口与回归约束。

CR passed: no major findings

- 两份直接用例 54 项通过。按五个源代码和测试路径选择的 PR 影响检查 16 个文件，165 项通过。本机测试记录 `2026-11-27T17-58-11-030Z-0c5cd605`。
- `pnpm typecheck`、`pnpm lint`、`git diff --check` 通过。影响计划报告 `native: false`。 [端到端核验 E1–E6](../../../../tests/test-revision-ui-review-fixes.md#执行结果)

## 验收

VR risk: low — 所有成果都有当前构建的可重复检查，验证只用受控回执和隔离书库。

VR review round: 1; reviewer: not applicable

| 需求 | 结果与证据 |
|---|---|
| 保存按钮同倍率 | 通过。两种状态均为 132 × 48 CSS px，14 px 字级。PDF 对照片使用等尺寸裁切。 |
| 制作链接与焦点 | 通过。继续、暂停、恢复的默认和悬停都是纯文字链接。Tab 焦点有可见轮廓，采集默认画面前已移开焦点和指针。旧图方框的具体来源未核实。 |
| 等待与暂停 | 通过。待继续使用箭头，暂停使用暂停符号。已保存修订先等待，授权后运行。恢复在同一版接续。 |
| 重绘影响 | 通过。完整重绘给出一次总幅数，部分重绘给出具体幅号，详略调整说明旧图失效及新幅数待定。 |
| 当前截图完整 | 通过。23 幅画面来自同一构建。索引注明浏览器、桌面视口及前后版本。 |
| 截图与文案对应 | 通过。画风图同时保留水彩绘本、影响说明和保存。编辑示例与测试故事一致。删幅图注使用「拟定标题与结语」。 |
| 窄屏布局 | 通过。320 × 900 下同组链接共行靠右换行，步骤动作对齐且页面宽度为 320 CSS px。编辑器底部可见。 |
| 重建 PDF | 通过。八页逐页渲染和文本提取。核对上沿、首页留白、图注和 23 个现行图片对象。保存、取消及关闭说明与现行行为相符。 |

[逐项截图、测量和 PDF 核验](https://github.com/yysun/shiqu/blob/73d6a18149c351155945d302c2aad2e981de7117/.docs/reviews/2026/11/27/revision-pdf-ui-audit.md#post-fix-verification)

VR passed: all acceptance criteria complete
