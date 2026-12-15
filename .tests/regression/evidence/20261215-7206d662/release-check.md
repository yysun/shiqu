# REGRESSION-C001 · 发布检查

候选 `7206d6622f8a6b18b8176cd549cab8d75ac33832` 在独立干净检出上按锁文件安装，macOS arm64、Node 24.22.1、pnpm 11.25.0。2026-12-15 16:38:14–16:38:34 UTC，执行 `pnpm release:check`，退出码 0。TypeScript、ESLint、Rust 格式检查通过。两个测试文件共 15 项通过，失败、跳过和取消均为 0。

运行号 `2026-12-15T16-38-25-950Z-7a203591`。执行前后 Git 工作区均干净。与 1.0.0 相同，[源码标识脚本](../../../../scripts/test-source.mjs)为零变更附加空输入 SHA-256 前缀 `+worktree.e3b0c44298fc`。登记使用干净提交的八位短哈希。

## 本地 npm 包补验

在另一份独立检出中运行 `pnpm run build:npm` 和 `pnpm run npm:smoke outputs/npm/apprun-shiqu-1.0.1.tgz`，退出码 0。隔离安装的 `@apprun/shiqu@1.0.1` 含 2455 个文件。HTTP 访问、重启、导出、备份、恢复、技能和退出均通过。本地压缩包 SHA-256 为 `d6646b57f5a0d3c1ff2425dea4e35afeb2521c1a64c230ebca6a5264ede38e9f`。公开包由标签工作流另行构建。
