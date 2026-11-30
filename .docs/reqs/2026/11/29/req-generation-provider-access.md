# 生成服务支持订阅、Claude API 密钥与本地模型

## 问题与结果

读者想用自己已有的订阅、API 账户或本机模型，完成同一套故事制作。拾趣已可复用 `codex login` 建立的 ChatGPT 登录，用 Codex 订阅做文字与插图。Claude Code 已有环境变量启用的文字适配器，设置还没有 Claude API 密钥选项。Gemini 已有 API 密钥路径。Ollama 已用于故事卡向量，读者还不能用它写分镜或审片。[使用指南](../../../../user-guide.md#如何选择后端) · [Claude 现有适配器](../../../../../server/claude-runner.ts) · [Ollama 现有用法](../../../../user-guide.md#故事卡索引与原文查找)

例如，只有 Claude Max 的读者可用自己 Claude Console 组织的密钥完成文字审核，再明确选择绘图服务。希望原文和提示词留在设备上的读者，可连接自己已运行的本地模型服务，将同一故事做到文字审核通过再停下。文本与图片的订阅组只提供现有 Codex。

## 首批交付

### Claude API 密钥（BYOK）

- [x] **A1 · 配置并识别计费。** 读者能在「生成服务与模型」选择「Claude API」作为文字服务，配置受支持的模型，使用自己 Claude Console 组织的密钥向 Anthropic 官方 Messages API 发起请求。设置可保存、替换和移除该密钥，桌面与 CLI 读取同一配置。设置标明使用该 API 组织的余额，符合条件的订阅用户可使用已领取的 API 赠额；API 赠额耗尽后的收费由其 API 组织的余额及配置决定。[Claude 订阅附带的 API 赠额](https://support.claude.com/en/articles/9876003-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan)
- [ ] **A2 · 文字制作走现有流程。** 选题、分镜、审核及修订的结构化结果通过现有校验后才保存。用可控响应覆盖无效密钥、限额、无效结构及重试，再在获准后用隔离短故事验证真实文字至审核通过。Claude API 只出现在文字服务选项，绘图前由读者明确选择当前支持的图片服务。[Claude 结构化输出](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)

### 本地文字模型（OpenAI 兼容）

- [x] **L1 · 连接 OpenAI 兼容的本地服务。** 读者选择「OpenAI 兼容」作为文字服务，填写 Base URL 和已安装的文字模型 ID。默认地址为 Ollama 的 `http://127.0.0.1:11434/v1`。首版沿用现有本地 Ollama 地址边界，允许配置本机服务端口。文字请求走 OpenAI 兼容的 `POST /v1/chat/completions`，服务须接受 `response_format` 的 `json_schema`。生成结果继续经过正式流程的分镜与审核校验。连接失败、模型不可用或结构化输出不兼容时，报告原因和下一步。生成模型与故事卡嵌入模型各自选择。[Ollama 兼容接口](https://docs.ollama.com/api/openai-compatibility)
- [x] **L2 · 用 Ollama 离线完成文字审核。** 使用预装的本地文字模型与隔离书库，断开外网并保留本机连接。通过正式制作入口，将一篇带原文的短故事做到分镜审核通过。用无效或截断的审核输出检查既有校验，模型中断、超时或取消后可从已保存进度重试。没有配置图片服务时仍可到达这个文字停点。插图由读者明确选择图片服务后继续制作。证据记录 Ollama 版本、模型 ID、耗时及审核结果。连接检查不能替代这项验收。

### DeepSeek API 密钥

- [x] **D1 · 可保存的文字服务。** 读者可在「文本 → API 密钥」选择 DeepSeek，保存、替换或移除自己的 DeepSeek 密钥，选择模型或沿用 `deepseek-flash`。DeepSeek 用量计入用户的 DeepSeek API 账户，连接检查只读取提供方元数据。DeepSeek 可用作纯文字服务，也可独立选择已有图片服务。
- [x] **D2 · 复用已有制作与验证。** 用已保存配置经正式入口完成受控分镜与审片，验证密钥仅用于 DeepSeek 官方端点，输出通过原有校验，进度与图片派发授权一致。用隔离副本验证设置升级、失败回滚和旧版兼容边界。真实 API 请求按项目规则单独授权。
- [x] **D3 · 桌面与 CLI 共用唯一生成设置。** 设置页与 CLI 配置命令写同一份提供方、模型和密钥。CLI、桌面与开发服务读取保存值。传入冲突的旧生成环境变量时仍使用保存值，设置页无需显示启动覆盖。书库路径及端口等运行参数继续由启动入口处理。
- [x] **D4 · 命令行缺省使用 Codex 订阅。** macOS 和 Linux 尚未选择生成服务时默认 Codex App Server，要求已登录 ChatGPT。已明确保存的服务和关闭生成优先。
- [ ] **D5 · Windows CLI 保留临时环境配置。** 尚未保存生成配置时，无人值守的 Windows CLI 可继续使用 `SHIQU_AI_PROVIDER` 和相匹配的完整临时配置。交互启动可用显式 `--config` 指定临时配置文件。已选服务、旧版已存密钥、独立图片设置和「关闭生成」优先。临时值不会写入共享设置，桌面和开发服务沿用共享设置。待在原生 Windows 复验。
- [ ] **D6 · 三平台统一 CLI 配置入口。** 已有完整配置或已关闭生成时直接启动。同一用户也可用 `--configure` 修改设置，或用 `config set --input -` 无人值守保存。macOS 与 Linux 首启缺省为 Codex 订阅。Windows 首次直接从交互终端启动时，由用户选择可用服务，内置 API 模型支持回车使用默认值，密钥隐藏输入，完成后保存并启动。第二次启动无需回答，环境里的其他密钥不更换计费账户。macOS 已验，待原生 Windows 和 Linux 验收。

### OpenAI 兼容地址

- [x] **C1 · 在同一个入口配置 Ollama 或远程服务。** 选择「OpenAI 兼容」，用现有模型和默认 Ollama 地址，或在拾趣所在电脑明确保存自定义 HTTPS Base URL、文字模型 ID 及可选的独立 API 密钥。CLI 及桌面从同一配置读取。协议要求兼容 Chat Completions 和 JSON Schema。现有 Ollama 文本及嵌入配置保留原有约束。
- [x] **C2 · 送往已确认的地址。** 用户在保存前看得到目标。保存或测试连接不提交故事正文，正式制作才向保存地址提交任务。禁止重定向。更换地址清除旧地址的密钥，其他服务的密钥不作为回退。远程地址及其密钥只在本机或 CLI 修改。使用受控远程端点验证请求与密钥归属。

## 订阅范围

文本与图片的「订阅」组只提供现有 Codex App Server。Claude 与 Gemini 订阅均移出本故事。Claude API 提供文字制作，Gemini API 密钥提供文字和图片制作。完整的模型选择界面验收继续暂停，本轮仅核对设置页布局。 [Codex App Server 适配器](../../../../../server/codex-runner.ts) · [早期订阅调查](../../../../tests/test-generation-provider-access.md#已撤出范围的个人订阅调查)

## 约束与范围

- [x] **既有 Codex 订阅回归。** 已配置 Codex 的用户升级后继续复用原有 `codex login`，包括已保存的自定义登录目录。用既有制作入口验证 Codex 可继续承担文字、绘图或两者，订阅不可用时沿用现有恢复方式。从拾趣设置发起首次 Codex 登录属于可单独评估的上手改进。
- 设置分别展示当前文字与图片服务、模型及用量来源。安装、登录、保存设置和只检查连接均不启动制作。失败时保留当前进度，切换提供方或计费方式必须由读者明确选择。远程阅读和既有可信局域网设置权限保留当前规则，变更或启用远程兼容地址限本机和 CLI。
- 沿用正式生产流程和本机共享设置。密钥和订阅令牌不出现在日志、设置读取响应、书库或作品导出中。验证旧设置、其他提供方密钥和既有启动方式兼容。若共享设置需要不可逆升级，先向维护者说明旧版本读取与回退代价，由维护者决定。书库与公开导出格式维持兼容。
- 首批本地接入只验收 Ollama 文字服务。LM Studio、llama.cpp、vLLM 等可沿用同一接口，后续通过离线制作验收再列为已支持。本地图像生成、自动安装运行器或模型、针对单一远程厂商的专用适配、多实例、T3 Code 依赖及新增 Codex Windows 支持均不在本次范围。保留 `codex login` 终端路径。
- 真实云端制作按项目规则征得维护者同意。真实 Claude API 验收仍按维护者决定暂缓。

## 文档衔接

- 更新[使用指南](../../../../user-guide.md#首次配置与修改服务)、[README](../../../../../README.md)、[开发指南](../../../../development.md)和[桌面说明](../../../../../desktop/README.md)中的提供方、用量与配置说明。说明 Claude API、DeepSeek、Ollama 和自定义 HTTPS 地址各自的配置与计费。涉及 CLI 输入或行为的改动同步到[内置技能](../../../../../skills/shiqu/SKILL.md)和[使用示例](../../../../use-as-skill.md)。
- 沿用 [Codex 订阅提供方](../../10/27/req-codex-subscription.md)、[可信局域网生成设置](../05/req-lan-provider-settings.md)和[独立文本与图片服务](../05/req-separate-text-image-providers.md)的既有承诺。文字停点沿用[制作生命周期](../../../../story-production-lifecycle.md)。
- 验收证据和未完成事项见[生成服务接入验收](../../../../tests/test-generation-provider-access.md#验收记录)。
