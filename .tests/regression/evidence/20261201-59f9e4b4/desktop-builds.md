# REGRESSION-C005 · 候选安装包

候选 `59f9e4b4fc64933c46367ff82f4636fac3fff923`。维护者同意后手动启动 [Desktop release](https://github.com/yysun/shiqu/actions/runs/46678591093)。共享检查、macOS arm64、Windows x64 均通过。macOS 包内服务冒烟通过。Windows 安装、包内服务冒烟、卸载均通过。发布任务按手动候选分支跳过。

| 下载文件 | SHA-256 |
| --- | --- |
| `shiqu-standard-macos-arm64.dmg` | `e6e5c707507deb64b7a1d24af467ab0ee508eeacaddf8e36681ed5e3f264f474` |
| `shiqu-standard-windows-x64-setup.exe` | `8860acb056d54b621f7b8ed9265b1253b6070a58dacef86a8277fe94dc9dfd98` |

DMG 以只读方式挂载并验证镜像内校验和，内置 Mach-O 为 arm64，应用版本为 1.0.0。两者均来自该次工作流的独立构件。Windows NSIS 封装是 32 位引导程序，目标程序架构与实际安装由 Windows 工作流验证。
