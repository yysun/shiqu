# 拾趣 1.0.1 发布核对

远端标签 `v1.0.1` 指向已签核的候选 `7206d6622f8a6b18b8176cd549cab8d75ac33832`。推送前钩子在隔离检出执行 `pnpm release:check`，类型、Lint、Rust 格式检查和 15 项测试全部通过。[维护者决定和七项放行](../../SUITE.md#维护者决定)

## 桌面

[标签工作流](https://github.com/yysun/shiqu/actions/runs/49606441411)重新构建并通过两个平台的原生检查与包内冒烟。[公开发布页](https://github.com/yysun/shiqu/releases/tag/v1.0.1)于 2026-12-15 18:00:33 UTC 发布。下载后重新计算的 SHA-256 与 [SHA256SUMS.txt](https://github.com/yysun/shiqu/releases/download/v1.0.1/SHA256SUMS.txt) 和 GitHub 资产摘要一致。macOS 磁盘映像通过 `hdiutil verify`。

| 安装包 | SHA-256 |
| --- | --- |
| shiqu-standard-macos-arm64.dmg | `43a2e56600fc7db1c371d8f7e704fc686ed6de177ba3fbb64bae55856c48ffa9` |
| shiqu-standard-windows-x64-setup.exe | `409c83e3c2b96916b367db8c10011c57f9d3d363bbb79e01de3ea96b7f95f541` |

## npm

[发布工作流](https://github.com/yysun/shiqu/actions/runs/49606441088)于 17:47:41 UTC 报告发布成功。[公共索引](https://registry.npmjs.org/@apprun%2Fshiqu/1.0.1)记录的发布时间为 17:59:04 UTC。`latest` 指向 `1.0.1`。18:01:38 UTC 核实[公开压缩包](https://registry.npmjs.org/@apprun/shiqu/-/shiqu-1.0.1.tgz)与通过测试的 CI 构件逐字节相同，均为 58,134,296 字节。CI 使用文件名 `apprun-shiqu-1.0.1.tgz`，公开文件名为 `shiqu-1.0.1.tgz`。按前者拼接的地址返回 404，不能据此判断发布失败。[构建来源](https://search.sigstore.dev/?logIndex=4422015166)

- SHA-1 `8874cb85ad596052c17d8e2079fdd284d7d2e226`
- 完整性 `sha512-5doJBhwWEyeQ6INNGx7FIIqu0ZKXwrqaDf47lDIw5c273apSZDzEnk6Hi7G0A93cd+BCWKUJ5t6Uhz0gMrTsJQ==`

## 耗时

2026-12-15，时间均为 UTC。[Main CI](https://github.com/yysun/shiqu/actions/runs/49590397850) 从 16:31:50 到 16:37:44，用时 5 分 54 秒。[手动桌面构建](https://github.com/yysun/shiqu/actions/runs/49591756013) 从 16:38:04 到 16:54:42，用时 16 分 38 秒。四项本地回归在 16:53:31 前全部通过，包含保障检查的两次重试。准备和验收记录于约 17:00 UTC 推送，维护者决定在 17:44 UTC 后登记。标签构建从 17:45:50 到 18:00:36，用时 14 分 46 秒。npm 发布和索引更新与桌面构建并行。
