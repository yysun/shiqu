# 生成服务设置审查

应用内浏览器对照历史基线 `70b99a39` 和当前实现。读者表单连接两个独立的正式服务，初始条件都是只读、空书架。桌面控制台经 `pnpm desktop:preview` 看到「生成服务与模型」入口。预览没有原生进程，入口的实际打开由正式 HTTP 服务和原生测试覆盖。

| 验证 | 观察 | 原图 |
| --- | --- | --- |
| 桌面 1280 × 720 | Claude API 和本地模型在文字服务列表中，选择、标题和保存区域可见。 | [改动前](beforeDesktop.jpg) · [改动后](afterDesktop.jpg) |
| 窄屏 390 × 844 | 两栏选项和底部操作在同一视口内，新增第三行仍可选。 | [改动前](beforeMobile.jpg) · [改动后](afterMobile.jpg) |
| 窄屏字段与绘图分工 | Claude API 显示 Console 密钥和组织用量。本地模型显示 Base URL、模型 ID 和离线条件。两者默认可暂不选图片。历史版本没有对应表单。 | [Claude API](claudeMobile.jpg) · [本地模型](localMobile.jpg) |

从表单保存 `gemma4:e4b` 和隔离 Ollama 地址，再测试连接。页面报告元数据检查通过，未生成内容。清空地址再次保存，回到默认 `http://127.0.0.1:11434/v1`。另有受控用例覆盖 Claude 密钥替换、移除及老绘图快照的继续行为。

[三页前后对比 PDF](settings-before-after.pdf) · [Ollama 连接结果原图](localDesktop.jpg) · [行为验收](../../../../../tests/test-generation-provider-access.md)
