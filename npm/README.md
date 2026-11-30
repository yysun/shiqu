# 拾趣 · Shiqu

用拾趣，把中国古典故事变成你自己的连环画。支持电脑与手机阅读，以及 PDF、PNG 长图和 ZIP 导出。故事、图片和阅读进度保存在你的电脑上。

[在线阅读拾趣好故事 →](https://yysun.github.io/awesome-shiqu/)

## 快速开始制作

三种方式，任选一种：

### 1. npx：一条命令启动

需要 **Node 24**：

```bash
npx @apprun/shiqu
```

按提示选择书库和生成服务，打开终端打印的网址即可使用。同一可信 Wi-Fi 下，手机可扫描终端二维码接着读。保持终端运行。按 Ctrl+C 等当前步骤保存后停服；提示后再按一次可立即停止。[CLI 使用说明](https://github.com/yysun/shiqu/blob/main/.docs/user-guide.md#cli-启动)

macOS 和 Linux 的 CLI 在未保存生成服务时默认使用 Codex 订阅，先用 `codex login` 登录。Windows 首次从终端直接启动会询问生成服务。三平台复用已保存的配置，可用 `--configure` 修改，脚本可用 `config set --input -`。Windows 尚未配置时，无人值守启动和显式 `--config` 仍支持临时环境配置。OpenAI 兼容文字可填写本机 Ollama 或自定义 HTTPS Base URL，远程服务可保存独立密钥。

在本机或可信局域网地址打开「设置 → 生成服务与模型」，可修改与桌面/CLI/技能共用的提供方、模型、推理和 API 密钥。桌面、CLI 与技能从同一配置读取，保存后用于新任务。已保存密钥不会返回浏览器，手机也可通过可信局域网地址编辑；互联网隧道和跨站页面不提供此能力。局域网设备共享配置权限，新输入密钥经 HTTP 提交，仅在可信网络使用。

### 2. Desktop：下载安装

内置 Node，无需另装运行环境。支持 Apple Silicon Mac（macOS 13.5+）和 Windows 10/11 x64。

[下载 macOS DMG](https://github.com/yysun/shiqu/releases/latest/download/shiqu-standard-macos-arm64.dmg) · [下载 Windows 安装程序](https://github.com/yysun/shiqu/releases/latest/download/shiqu-standard-windows-x64-setup.exe) · [版本与校验文件](https://github.com/yysun/shiqu/releases/latest)

打开拾趣，在「设置」中选择生成服务，保存并启动，再点击「在浏览器打开」。安装包未签名，首次打开的系统提示见[桌面版入门](https://github.com/yysun/shiqu/blob/main/.docs/user-guide.md#桌面版入门)。

升级现有书库前，停止共用该书库的服务，并将桌面与 CLI 一起更新到 0.17.0。首次打开时会创建并校验整库备份，再将格式 1、2、3 直接升级到格式 4。[升级与回退说明](https://github.com/yysun/shiqu/blob/main/.docs/user-guide.md#升级到-0170)

### 3. Skill：让 Codex 帮你制作

普通 NPX 服务或桌面「启动服务」成功后会自动准备当前用户的技能。桌面内置 CLI，无需系统 Node/npm；NPX 使用需要 **Node 24**。也可手动安装：

```bash
npx @apprun/shiqu skill install --scope global
```

安装后，Codex 优先使用已登记的桌面内置 Node/CLI，其他安装通过 `npx --yes @apprun/shiqu@<技能版本>` 调用，无需 pnpm。启动仅按已有自动更新同意同步随包技能，保留用户修改和宿主停用选择。`skill auto-install off` 关闭启动集成；`SHIQU_SKILL_AUTO_INSTALL=off` 仅跳过本次，不改变更新同意。不会全局安装 `shiqu` 命令；源码开发仍使用 `pnpm cli`。

然后在 Codex 中说：

```text
$shiqu 从《庄子》中找一个关于善意与误解的故事，用水墨写意。
先给我候选和制作方案，确认后再生成插图，完成后导出离线预览和公开 ZIP。
```

CLI 会发现或自动启动本机服务。桌面或浏览器服务在线时，CLI 经同一服务查询、制作和编辑。[提示词示例](https://github.com/yysun/shiqu/blob/main/.docs/use-as-skill.md) · [技能安装与配置](https://github.com/yysun/shiqu/blob/main/.docs/user-guide.md#cli-与-codex-技能)

生成服务可选 Codex、OpenAI API 或 Gemini，也可选择只读。Codex 需 macOS / Linux，并另行安装和登录 Codex CLI；OpenAI API 与 Gemini 使用各自 API 密钥并单独计费。[如何选择后端](https://github.com/yysun/shiqu/blob/main/.docs/user-guide.md#如何选择后端)

## CLI 命令

以下命令均加上前缀 `npx @apprun/shiqu`。不带子命令时启动浏览器服务。普通书库子命令会复用同库的运行实例或自动启动短时本机服务。浏览器或桌面在线时，CLI 经同一实例查阅和制作。空闲可在线备份，有在途任务时等待收尾。

| 命令 | 用途 |
| --- | --- |
| `help --json` | 查看命令目录、参数、JSON 输入与示例 |
| `init`, `status` | 显式初始化书库，或检查书库完整性与数量统计 |
| `catalog`, `books`, `themes`, `styles` | 列出书籍、主题和画风 |
| `books contents BOOK_ID --query TEXT` | 浏览或搜索书籍的章节和可用的故事段落，查询条件可省略 |
| `books install-vectors` | 安装同版预制向量。先安装原典并配置本机 Ollama 和 `qwen3-embedding:0.6b` |
| `books install` | 从 GitHub 在线安装当前应用指定版本的可选古典书库。应用升级时可复用同一书库。作品数据继续使用 `--data-dir`，运行中的服务重启后读取新位置 |
| `books search TEXT [BOOK_ID] --limit 5` | 按标题、梗概和原文检索已安装书库的故事卡。检索时指定书名；仅有一本手动导入索引时可省略书名。返回原文预览与出处，无需启动服务或调用模型。加 `--brief` 只显示书名、索引中的故事标题、章节和段落 |
| `stories list`, `stories get ID`, `stories current ID` | 查看故事列表、故事详情与当前版本 |
| `stories create --input FILE` | 保存新故事的选题条件 |
| `stories setup`, `stories search`, `stories choose`, `stories confirm` | 设置要求、查找候选、选择故事与确认制作 |
| `books index-import BOOK_ID FILE --data-dir DIRECTORY` | 导入自制离线 SQLite 索引到指定书库。匹配版次的手动索引优先，并随该书库备份 |
| `books import FILE --title TITLE --accept-rights` | 将 TXT、HTML、无 DRM 的 EPUB 或公开网页导入草稿。用 `books structure DRAFT_ID` 核对章节，再用 `books confirm DRAFT_ID` 加入本地书库 |
| `books cards BOOK_ID --estimate` | 查看导入书的故事卡生成预估。去掉 `--estimate` 开始生成，可暂停后续跑 |
| `run ID`, `stories run ID` | 制作指定故事；`--until` 可选 candidates、prepared、reviewed 或 completed。该书有索引时，提取会先核对候选原文。没有可用候选时逐章阅读选定范围。自动选题的双词预设须在同一篇原文中找到两侧及其联系，例如「善意与误解」须有善举及由此产生的误解。新复核的候选可带 `matchScore`（0 到 100），表示该篇故事的主题贴合度 |
| `stories edit ID --input FILE` | 使用 `stories revisions ID` 返回的 token 保存修改版本。用 `changes.redrawPages` 指定换图幅号，并可用 `changes.redrawNotes` 提供逐幅说明 |
| `stories continue NEW_ID --request-id UUID` | 解除新版的「已保存，等待继续」，再对该版本执行 `run`。等待期间 `run` 返回 `continue_required` |
| `stories pause`, `stories resume`, `stories stop` | 暂停、恢复或停止故事制作 |
| `stories retry`, `stories override` | 重试当前故障，或明确跳过审核问题 |
| `stories rename`, `stories delete`, `stories restore`, `stories favorite`, `stories reference` | 改名、删除、恢复、收藏故事，或设置本书参考图 |
| `stories revisions`, `stories prompts`, `stories review-history`, `stories source` | 查看版本、提示词、审核记录与原文 |
| `stories reselect`, `stories replace`, `stories cancel-reselection` | 发起、应用或取消重新选题，也可用 `stories setup` 给草稿指定已核对的原文范围 |
| `preview ID --output FILE` | 导出可独立打开的离线 HTML 预览 |
| `export ID --format FORMAT --output FILE` | 导出 json、md、zip、pdf 或 png |
| `skill show`, `skill install`, `skill check`, `skill update`, `skill auto-install` | 查看、安装、检查、更新技能或设置启动安装偏好 |
| `config get`, `config set`, `config reset` | 查看、保存或重置共享生成服务配置 |
| `backup DIR`, `verify-backup DIR`, `restore DIR`, `diagnostics FILE` | 备份、校验、恢复书库，或导出脱敏诊断 |
| `api METHOD reader/ROUTE` | 在当前进程调用允许的 reader 接口 |

安装后可试用 `npx --yes @apprun/shiqu books search 种梨 聊斋志异 --limit 5 --brief`。在应用的「设置 → 嵌入模型与故事卡索引」连接匹配的本机 Ollama 模型可使用预制向量，也可按书另建索引。自建索引随作品库备份。旧版 `books index-install` 仍停用，`books index-import` 导入的用户索引可用于文字检索。

源码工作树可为单本书制备索引。《聊斋志异》《世说新语》《战国策》《子不语》《太平广记》及三言二拍沿用原文篇目边界。三言二拍按卷生成主故事摘要，并用片段向量覆盖通过原文校验的整卷。《酉阳杂俎》《山海经》《博物志》《浮生六记》先切分再筛选可独立成篇的叙事。制备脚本使用本机 Ollama 生成向量。以《世说新语》为例，单独调用 `cards` 可指定 Codex 订阅的 Luna 生成摘要。

```bash
node scripts/experiment-soushen-search.mjs build --raw --book 世说新语
node scripts/experiment-soushen-search.mjs cards --book 世说新语 --model gpt-6-luna
node scripts/experiment-soushen-search.mjs refs --book 世说新语
pnpm run cli books index-import 世说新语 .data/story-index-build/shishuo.sqlite --data-dir .data/dev-local
```

需要语义切分的书可在 `build --raw` 上加 `--boundary-model gpt-6-luna`。例如 `node scripts/experiment-soushen-search.mjs build --raw --book 庄子 --volume 3 --boundary-model gpt-6-luna` 只制备《养生主》。同一个索引后续建库须沿用切分模型。

只有显式 `run` 执行 AI 生成，其他命令只查看或保存状态。故事操作需传入故事 ID；选题操作还需 `--generation N`。JSON 输入使用 `--input FILE`，或用 `--input -` 从标准输入读取。各命令的必填字段与恢复规则见 `help --json`。

用 `--data-dir DIR` 指定书库。ZIP、PDF、PNG 要求当前版本全部图片完成，导出路径必须尚不存在。恢复书库需显式指定尚不存在的 `--data-dir DIR`。[完整命令流程](https://github.com/yysun/shiqu/blob/main/.docs/user-guide.md#直接使用命令) · [备份、恢复与诊断](https://github.com/yysun/shiqu/blob/main/.docs/user-guide.md#书库维护命令)

### 浏览器服务启动参数

| 参数 | 用途 |
| --- | --- |
| `--port PORT`, `--host ADDRESS` | HTTP 端口（默认 3000）与监听地址（默认 0.0.0.0）；仅限本机访问时使用 `--host 127.0.0.1` |
| `--data-dir DIR`, `--config FILE` | 指定书库目录，或加载端口等启动参数 |
| `--configure`, `--reset-providers` | 配置或清除已保存的生成服务设置与密钥 |
| `--backup DIR`, `--verify-backup DIR`, `--restore DIR`, `--diagnostics FILE` | 维护命令的参数形式，每次单独执行一项 |
| `--help`, `--version` | 查看启动帮助或当前版本 |

## 更多说明

[使用指南](https://github.com/yysun/shiqu/blob/main/.docs/user-guide.md) · [手机阅读](https://github.com/yysun/shiqu/blob/main/.docs/user-guide.md#在手机上阅读) · [制作与导出](https://github.com/yysun/shiqu/blob/main/.docs/user-guide.md#制作与阅读故事) · [常见问题](https://github.com/yysun/shiqu/blob/main/.docs/user-guide.md#常见问题)

## 开发者

源码开发使用 **Node 24.22.1** 与 **pnpm 11.25.0**：

```bash
nvm install
nvm use
corepack enable pnpm
pnpm run setup
pnpm dev
```

桌面 UI 预览用 `pnpm desktop:preview`，源码目录的 CLI 帮助用 `pnpm cli help --json`。[开发指南](https://github.com/yysun/shiqu/blob/main/.docs/development.md) · [桌面开发与打包](https://github.com/yysun/shiqu/blob/main/desktop/README.md)

## 来源与许可

项目原创代码与文档采用 [Apache-2.0](https://github.com/yysun/shiqu/blob/main/LICENSE)，另见 [NOTICE](https://github.com/yysun/shiqu/blob/main/NOTICE)。古典原文遵循各自的[来源许可](https://github.com/yysun/shiqu/blob/main/data/library/source-notices.md)。生成的故事与插图不会自动适用代码许可，分享前请检查[署名与转载说明](https://github.com/yysun/shiqu/blob/main/.docs/user-guide.md#署名与转载)及 [ZIP 内容](https://github.com/yysun/shiqu/blob/main/.docs/user-guide.md#zip-内容与提示词分享)。
