# 拾趣 0.19.0 发布核对

远端标签 `v0.19.0` 指向已签发的候选 `786619e5b9c17e879c61871b2bd2587d3abc6b62`。标签推送前在隔离检出运行 `pnpm release:check`，15 项测试通过，类型检查、Lint 和 Rust 格式检查均通过。[维护者签核](../../SUITE.md#结论)

## 桌面安装包

桌面发布工作流在标签提交上重新构建并冒烟验证两个平台的安装包。GitHub 于 `2026-11-28T20:38:21Z` 公开发布。两个公开安装包的哈希与候选构件不同，与本次发布附带的 `SHA256SUMS.txt` 及 GitHub 记录的文件摘要一致。`2026-11-28T20:39:05Z` 从发布页下载后的 `shasum -a 256 -c SHA256SUMS.txt` 两项均通过。[桌面发布工作流](https://github.com/yysun/shiqu/actions/runs/46186632074) · [GitHub 发布页](https://github.com/yysun/shiqu/releases/tag/v0.19.0)

| 公开安装包 | SHA-256 |
| --- | --- |
| `shiqu-standard-macos-arm64.dmg` | `752033a086645044f351f8970e683fc14f5991867abfcb3f9e385b1f34dd2a1e` |
| `shiqu-standard-windows-x64-setup.exe` | `d79adec0476dc4969bbf08e6482bd7493b1801af213f4e7a7b81f8ace013d271` |

## npm

npm 发布工作流于 `2026-11-28T20:30:53Z` 成功。`2026-11-28T20:38:15Z` 从公共 Registry 下载的 tarball 与工作流发布构件逐字节一致，包内名称和版本为 `@apprun/shiqu@0.19.0`，公共索引的 `latest` 指向 `0.19.0`。[npm 发布工作流](https://github.com/yysun/shiqu/actions/runs/46186632044) · [公共 Registry 元数据](https://registry.npmjs.org/@apprun%2Fshiqu/0.19.0)

- SHA-1 `490250021962954e59508618a92d7ab64a33d46b`
- SHA-512 完整性 `sha512-GVuzAcRl0drR3ss2SrWiTJL9Kmg0qXpWnAfqEeg2wZsWtQrgprj8sbWuimGT0w8P0Q+/s+9HzeQzVTE5Q/0htg==`
