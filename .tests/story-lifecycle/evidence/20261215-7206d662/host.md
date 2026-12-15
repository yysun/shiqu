# STORY-LIFECYCLE-C075 · 宿主边界与恢复

候选 `7206d6622f8a6b18b8176cd549cab8d75ac33832`。独立 macOS arm64 检出，Node 24.22.1，受控模型与隔离 SQLite。核对[宿主入口](../../../../tests/host-work.test.mjs)及[CLI 服务](../../../../tests/cli-service.test.mjs)的保存和重放用例。

运行中和已获恢复授权的工作受到保护。更新后的提示词与三种合法尺寸按提交保留，非法图片、跨故事套图和过期提交被拒绝。恢复队列清除重叠项并只补缺图。经 CLI 保存并重放后仍等待确认。所在测试组的[结果与平台条件](../../../changes/evidence/20261215-7206d662/service.md)。
