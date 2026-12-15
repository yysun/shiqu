# UPGRADE-C001 · 在原生 1.0.1 中打开 1.0.0 书库副本

候选 `7206d6622f8a6b18b8176cd549cab8d75ac33832`。通过 1.0.0 的内置 CLI 和受控回执制作独立样本，停服后复制。原生 macOS arm64 1.0.1 打开副本。书库格式 4、迁移 0028 不变，未触发升级。对照[旧版基线](old-upgrade-result.json)和[新版结果](upgrade-result.json)。

- [书架](upgrade-shelf.jpg)仍有三篇。[首版](upgrade-v1.jpg)和[修订版](upgrade-v2.jpg)的第二幅均可读。第二版的配文和父版本关系保留。六个测试 PNG 的字节数和 SHA-256 保持，夹具使用同色图片，不能区分相同图片的次序。
- [暂停中的故事](upgrade-paused.jpg)依旧显示恢复入口。打开前后任务数为 0，没有自动制作。
- 桌面先启动后，用本地打包目录的 1.0.1 CLI 读取两次 `stories list`。均与书架三篇作品的 ID 一致，服务进程号保持 24058。[同一服务核对](crosscheck.json)
