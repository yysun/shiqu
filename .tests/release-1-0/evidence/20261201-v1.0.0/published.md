# 拾趣 1.0.0 发布核对

远端标签 `v1.0.0` 指向已签发的候选 `59f9e4b4fc64933c46367ff82f4636fac3fff923`。推送前钩子在隔离检出运行 `pnpm release:check`，15 项测试、类型检查、Lint 和 Rust 格式检查通过。[维护者签核](../../SUITE.md#结论)

## 桌面安装包

两个平台从标签提交重新构建并通过原生冒烟。GitHub 于 `2026-12-01T16:25:11Z` 公开发布。重新下载 2 个安装包和 `SHA256SUMS.txt`，重新计算的摘要与随附文件和 GitHub 资产摘要一致。[桌面发布工作流](https://github.com/yysun/shiqu/actions/runs/46688141269) · [公开发布页](https://github.com/yysun/shiqu/releases/tag/v1.0.0)

| 公开安装包 | SHA-256 |
| --- | --- |
| `shiqu-standard-macos-arm64.dmg` | `eafb680171b1dfb36a4cb9282ec436bc1588b99a755ed336a3059b4dfd0d1b7d` |
| `shiqu-standard-windows-x64-setup.exe` | `7d54acddeb3d3c31409da481b564c21d7d19c92a7076c84d6f36b11c1a7ab598` |

## npm

npm 工作流成功。Trusted Publishing 于 `2026-12-01T16:14:06Z` 接收 `@apprun/shiqu@1.0.0`。于 `16:31:50Z` 确认公共索引中可查询该版本，且 `latest` 已指向 `1.0.0`。索引中的包名、版本和两个摘要均与通过冒烟的 CI 构件一致。[npm 发布工作流](https://github.com/yysun/shiqu/actions/runs/46688140941) · [公共 Registry 元数据](https://registry.npmjs.org/@apprun%2Fshiqu/1.0.0) · [签署的构建来源](https://search.sigstore.dev/?logIndex=4203301414)

- SHA-1 `a20241f518501c40c1c414b950da329276b96303`
- SHA-512 完整性 `sha512-yqw/FT0s5X5mBrODXSgZZWiAJ0m27PTJeoRwzOtTZh9UYXGx6uSxXUJ2Rt90FJfN+WbWcUAmTUlJvo6qJue7Aw==`

索引更新后，下载地址短暂返回 HTTP 404。于 `16:37:04Z` 从公共 Registry 下载成功，与工作流发布构件逐字节一致。于 `16:37:21Z` 用独立缓存运行 `npm pack` 再次下载成功，文件与直接下载一致，`npm view @apprun/shiqu@latest version` 返回 `1.0.0`。
