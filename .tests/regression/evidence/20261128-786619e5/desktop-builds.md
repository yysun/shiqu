# REGRESSION-C005 · 0.19.0 双平台候选安装包

候选 `786619e5b9c17e879c61871b2bd2587d3abc6b62`。推送后的 [Main CI](https://github.com/yysun/shiqu/actions/runs/46181762761) 已通过。手动 [Desktop release 46181907845](https://github.com/yysun/shiqu/actions/runs/46181907845) 的提交一致，事件为 `workflow_dispatch`。双平台构建与包内冒烟通过，发布任务跳过，未生成正式发布。

| 候选安装包 | 下载后计算的 SHA-256 |
| --- | --- |
| macOS arm64 DMG | `6f1bc35c6c7ee359e200054aa69cd22d559ae803ccf0f09b01fa8f04dbfd429b` |
| Windows x64 NSIS EXE | `334d042b85c1b211f6102cadfc2f0ef112f159faa67bb3bef5958270cdf7f9f7` |

macOS 构建对打包后的运行时完成真实启动、空书架、重启和停止，下载的磁盘镜像另经 `hdiutil verify` 核对并确认 Bundle 版本为 0.19.0。Windows runner 实际安装、启动包内运行时、验证空书架和重启，然后卸载。两平台均使用内置 Node 24.22.1。
