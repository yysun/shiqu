# 生成服务接入

## 摘要

- 三平台 CLI 优先使用已保存的生成配置，共用 `--configure` 和 `config set --input -`。macOS 和 Linux 首启默认 Codex 订阅。Windows 首次直接从终端启动时进入问答，非交互或显式 `--config` 仍兼容临时环境配置。Claude 交互配置支持默认模型。
- 更新文本与图片分组。订阅保留 Codex，文字支持 Claude API、DeepSeek 和 OpenAI 兼容服务。OpenAI 兼容保留 Ollama，同一入口可保存远程 HTTPS 地址及可选独立密钥。
- 首次写入需要扩充凭据槽的共享设置时先校验备份。扩充仍使用 v3，作品库未迁移。

## 验证

隔离配置及受控传输覆盖保存、派发、撤销、兼容旧书库快照和默认 Codex。远程目标的 GET 与 POST 拒绝 307 跳转，换址清除旧密钥。设置页做了桌面与手机宽度的布局核对，完整界面验收继续暂停。 [验收记录](../../../../tests/test-generation-provider-access.md) · [前后对比](https://github.com/yysun/shiqu/blob/6370cf3c0d15e8a6c11e7f0b17b6cd9fc8535a4b/.docs/reviews/2026/11/29/provider-settings-header/comparison.pdf)

独立提交候选在 macOS 通过 836 项影响、227 项启动及 30 项 Rust 原生测试。影响检查跳过 3 项夹具条件用例，启动套件跳过 1 项 Windows 专用用例，Rust 单独打包资源的用例留给桌面构建验收。真实 PTY 通过 7 个场景，私有 stdin、冲突密钥和保存后重启另有 CLI 进程测试。TypeScript 类型检查、lint、Rust 格式和本地 npm 包离线安装验证通过。测试使用合成密钥和隔离数据。

生成服务候选与古典书库改动分开核对。提交包含生成服务的需求、计划、测试记录和已引用的界面证据。

## 验收结论

VR incomplete: D5 的原生 Windows 无人值守、显式 `--config` 和托管进程隔离待执行。D6 的原生 Windows 交互、密钥隐藏、取消、重启和 Linux 首启、脚本配置待执行。A2 真实 Claude Console 审核与模型分组的完整视觉复验按维护者决定继续暂缓。
