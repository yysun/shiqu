# 生成服务支持订阅、Claude API 密钥与本地模型

## 问题与结果

读者想用自己已有的订阅、API 账户或本机模型，完成同一套故事制作。拾趣已可复用 `codex login` 建立的 ChatGPT 登录，用 Codex 订阅做文字与插图。Claude Code 已有环境变量启用的文字适配器，设置还没有 Claude API 密钥选项。Gemini 已有 API 密钥路径。Ollama 已用于故事卡向量，读者还不能用它写分镜或审片。[使用指南](../../../../user-guide.md#如何选择后端) · [Claude 现有适配器](../../../../../server/claude-runner.ts) · [Ollama 现有用法](../../../../user-guide.md#故事卡索引与原文查找)

例如，只有 Claude Max 的读者可用自己 Claude Console 组织的密钥完成文字审核，再明确选择绘图服务。希望原文和提示词留在设备上的读者，可连接自己已运行的本地模型服务，将同一故事做到文字审核通过再停下。Claude 和 Gemini 个人订阅仍是目标，只有供应商支持拾趣的用法、实际制作通过验证，才在设置中开放订阅选项。

## 首批交付

### Claude API 密钥（BYOK）

- [x] **A1 · 配置并识别计费。** 读者能在「生成服务与模型」选择「Claude API」作为文字服务，配置受支持的模型，使用自己 Claude Console 组织的密钥向 Anthropic 官方 Messages API 发起请求。设置可保存、替换和移除该密钥，桌面与 CLI 读取同一配置，显式启动覆盖继续优先。设置标明使用该 API 组织的余额，符合条件的订阅用户可使用已领取的 API 赠额；API 赠额耗尽后的收费由其 API 组织的余额及配置决定。[Claude 订阅附带的 API 赠额](https://support.claude.com/en/articles/9876003-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan)
- [ ] **A2 · 文字制作走现有流程。** 选题、分镜、审核及修订的结构化结果通过现有校验后才保存。用可控响应覆盖无效密钥、限额、无效结构及重试，再在获准后用隔离短故事验证真实文字至审核通过。Claude API 只出现在文字服务选项，绘图前由读者明确选择当前支持的图片服务。[Claude 结构化输出](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)

### 本地文字模型（OpenAI 兼容）

- [x] **L1 · 连接 OpenAI 兼容的本地服务。** 读者选择「本地模型」作为文字服务，填写 Base URL 和已安装的文字模型 ID。默认地址为 Ollama 的 `http://127.0.0.1:11434/v1`。首版沿用现有本地 Ollama 地址边界，允许配置本机服务端口。文字请求走 OpenAI 兼容的 `POST /v1/chat/completions`，服务须接受 `response_format` 的 `json_schema`。生成结果继续经过正式流程的分镜与审核校验。连接失败、模型不可用或结构化输出不兼容时，报告原因和下一步。生成模型与故事卡嵌入模型各自选择。[Ollama 兼容接口](https://docs.ollama.com/api/openai-compatibility)
- [x] **L2 · 用 Ollama 离线完成文字审核。** 使用预装的本地文字模型与隔离书库，断开外网并保留本机连接。通过正式制作入口，将一篇带原文的短故事做到分镜审核通过。用无效或截断的审核输出检查既有校验，模型中断、超时或取消后可从已保存进度重试。没有配置图片服务时仍可到达这个文字停点。插图由读者明确选择图片服务后继续制作。证据记录 Ollama 版本、模型 ID、耗时及审核结果。连接检查不能替代这项验收。

## Claude 与 Gemini 个人订阅

| 提供方 | 现阶段能确认的范围 | 开放订阅选项前要确认的事 |
| --- | --- | --- |
| Claude Code | Anthropic 允许在规定条件下提供原版 Claude Code，由读者自己登录并承担用量。其文档限制第三方代办 Claude 登录或转发个人订阅请求。拾趣现有环境变量适配器强制使用 `claude.ai`，只覆盖文字，技术可用性和发布适用性须分别核对。 | 核实 Anthropic 对拾趣调用原版 CLI 执行非交互式故事制作的适用条件，包括交互授权、队列续跑及此次调用实际消耗的额度。当前可用的产品接入路径是独立的 Claude API 选项。 [Claude Code 集成及授权规则](https://code.claude.com/docs/en/legal-and-compliance#can-customers-offer-claude-code-in-their-products) · [现有登录参数](../../../../../server/claude-runner.ts) |
| Gemini（Google AI 订阅） | Google 支持使用原版 Antigravity ACP 及原生 OAuth 的单用户交互会话。用户直接发送提示，由 Antigravity 自己控制系统提示、工具和会话。Google 明确将外部应用注入系统提示、自动编排和任务队列排除在个人订阅范围之外。 | 拾趣现有正式制作由应用生成系统提示并编排分镜、审片与续跑。等供应商提供覆盖该场景的正式授权再进入制作试验。独立的手动交互入口需要另行确认产品范围。 [Google 对 T3 Code 的说明](https://discuss.ai.google.dev/t/conflicting-guidance-on-using-t3-code-with-personal-google-ai-subscriptions/197131/3) · [Google 对外部编排的说明](https://discuss.ai.google.dev/t/tos-clarification-is-opencode-antigravity-acp-official-agy-acp-in-opencode-permitted-under-the-antigravity-terms-of-service/202970/2) · [Google 对队列的说明](https://discuss.ai.google.dev/t/tos-clarification-is-openbot-official-antigravity-acp-server-permitted-under-the-antigravity-terms-of-service/197826/2) |

- [ ] **S1 · 单独验证实际订阅用量。** 每家先取得覆盖拟上线场景的官方依据，再用相应官方客户端和用户自己的账号，在隔离数据上做一次明确触发的短故事试验。记录登录方式、文字审核和供应商用量证据。能验证的仅为交互式使用时，产品范围限定在该场景，队列自动运行仍待确认。支持完整图文才验收首幅和参考图续幅。证据不足或生产结果无法通过校验时，该供应商的订阅入口保持待定，首批交付独立推进。
  - [ ] **Gemini 订阅。** 原版 `antigravity-acp` 1.5.2 已通过断网握手，声明 `oauth-personal`。正式制作试验须有覆盖拾趣自动编排的官方授权，才可验证账户、实际扣量和审片结果。[Google 对外部编排的说明](https://discuss.ai.google.dev/t/a-question-regarding-the-usage-limitations-of-antigravity-acp/202556/2)
  - [ ] **Claude 订阅。** 验证本机原版 Claude Code 通过原生登录接入文字制作。发送故事正文之前须能约束实际推理的认证来源，订阅登录失效时应停止调用。验收同时核对 Anthropic 的集成条件和实际订阅用量；账户开启的额外用量按供应商规则计费。[Claude Code 集成条件](https://code.claude.com/docs/en/legal-and-compliance#can-customers-offer-claude-code-in-their-products) · [登录到期和凭据回退](https://code.claude.com/docs/en/authentication#after-the-login-expires) · [额外用量](https://support.claude.com/en/articles/12429409-manage-usage-credits-for-paid-claude-plans)

## 约束与范围

- [x] **既有 Codex 订阅回归。** 已配置 Codex 的用户升级后继续复用原有 `codex login`，包括自定义登录目录和启动覆盖。用既有制作入口验证 Codex 可继续承担文字、绘图或两者，订阅不可用时沿用现有恢复方式。从拾趣设置发起首次 Codex 登录属于可单独评估的上手改进。
- 设置分别展示当前文字与图片服务、模型及用量来源。安装、登录、保存设置和只检查连接均不启动制作。失败时保留当前进度，切换提供方或计费方式必须由读者明确选择。远程阅读和既有可信局域网设置权限沿用当前规则。
- 沿用正式生产流程和本机共享设置。密钥和订阅令牌不出现在日志、设置读取响应、书库或作品导出中。验证旧设置、其他提供方密钥和既有启动方式兼容。若共享设置需要不可逆升级，先向维护者说明旧版本读取与回退代价，由维护者决定。书库与公开导出格式维持兼容。
- 首批本地接入只验收 Ollama 文字服务。LM Studio、llama.cpp、vLLM 等可沿用同一接口，后续通过离线制作验收再列为已支持。本地图像生成、自动安装运行器或模型、OpenRouter、自定义云端地址、多实例、T3 Code 依赖及新增 Codex Windows 支持均不在本次范围。保留 `codex login` 终端路径。
- 真实授权由账号持有人完成。真实云端制作按项目规则征得维护者同意。Claude 和 Gemini 订阅的发布范围取决于 S1，Claude API 与本地文字服务无需等待这两条订阅路径。

## 文档衔接

- 更新[使用指南](../../../../user-guide.md#首次配置与修改服务)、[README](../../../../../README.md)、[开发指南](../../../../development.md)和[桌面说明](../../../../../desktop/README.md)中的提供方、用量与配置说明。保留现有 Claude Code 环境变量入口的说明，独立说明新的 Claude API 路径。涉及 CLI 输入或行为的改动同步到[内置技能](../../../../../skills/shiqu/SKILL.md)和[使用示例](../../../../use-as-skill.md)。
- 沿用 [Codex 订阅提供方](../../10/27/req-codex-subscription.md)、[可信局域网生成设置](../05/req-lan-provider-settings.md)和[独立文本与图片服务](../05/req-separate-text-image-providers.md)的既有承诺。文字停点沿用[制作生命周期](../../../../story-production-lifecycle.md)。
- 验收证据和未完成事项见[生成服务接入验收](../../../../tests/test-generation-provider-access.md#验收记录)。
