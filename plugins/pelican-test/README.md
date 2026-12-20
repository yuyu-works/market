Ask for a pelican riding a bicycle in English or Chinese. Or draw a new bird, scene and vehicle, reuse a seed in the same language, or write your own prompt. Compare two or three targets or low and high effort on one compatible API. All samples in a run receive the same prompt.

Open Start Pelican Test in Search or the pane beside a conversation. On this plugin's page, configure up to three HTTPS targets. Enter a base URL such as https://example.org/gateway/v1, a protocol, model ID and secret key. Keep keys out of URLs, prompts and other fields. Replace the key when changing providers. Review the actual destination before confirming. The optional connection check sends one short request capped at 16 tokens.

Choose a signed-in agent by local ID. Edit the comma-separated list of IDs on this page if needed. The host starts a fresh scratch session with the agent's remembered model and effort. The official CLI handles sign-in. Tools and additional model calls are possible. The plugin checks session summaries and reads only the first turn of sessions it started. The host limits starts to 10 per 24 hours and trims replies to 24 KiB per turn. The plugin cannot set agent output limits or see exact usage.

Charges may apply. Calls run sequentially without retries or failover. API calls go directly to your configured endpoints with a 60-second timeout and 256 KiB response limit. Effort controls require model support. Refresh Results for progress. Cancel stops the queue and discards pending replies. Sent requests may still cost money. Stop active agents in the sidebar. Agent polling ends after about ten minutes.

Only sanitized static SVG is shown. Open Copy SVG to copy large drawings in parts, or choose a drawing via @ to attach it to a message. Up to 12 recent results share 256 KiB of local storage. Excess artwork expires on unload. Agent sessions retain their own history. Missing usage and model aliases can trigger hints. These do not establish model quality. No telemetry.

在搜索中选「开始鹈鹕测试」，或打开会话旁的面板。可用中英文经典题、带种子的随机题或自定义题，同题对比两三个目标，或对比同一接口的高低推理。到插件页设置最多三个 HTTPS 接口，保留中转站前缀，密钥只填在密钥栏。换地址时请更换密钥。也可用英文逗号列出已登录的本机智能体 ID。订阅登录由官方 CLI 处理，沿用智能体的模型和推理设置，可能调用工具或多次请求模型。

每次需确认地址和费用，试连只发一次，最多 16 token。接口从本机直连，单次限 60 秒。任务按顺序运行，不重试、不切换账号。刷新查看进度，取消会停止后续请求，已发出的仍可能计费。已启动的智能体请在侧栏中停止。最多保留 12 条本地记录，超出 256 KiB 的图仅临时保留。图经过清洗，可分段复制或用 @ 选择后带到会话。诊断提示仅供参考。

Model fingerprint
Choose Detect model fingerprint in Search, review an API target and confirm 1, 3 or 5 rounds (3, 9 or 15 requests). Each asks for 292–332 integers from 1 to 355. For a gateway alias, pick the matching ID from Reference IDs and enter it in the form. No agent sessions are used. The offline scorer compares three independent replies per round. Scores are relative to the 84 known models, never proof of identity. The same reference must lead every round at 80% or more for a resemblance. A mismatch also requires three or more rounds and the claimed reference below 5% in each. Otherwise the result is inconclusive. Only summaries are saved.

Based on Ikaleio/dubias (https://github.com/Ikaleio/dubias), MIT, Copyright (c) 2026 xqy2006. See LICENSE.dubias. The JS scorer and templates follow sdk/go at e6a18949. The offline bank and detector are from dbd87fdc.

在搜索里选「检测模型指纹」，仅支持接口。选择 1、3 或 5 轮，共 3、9 或 15 次请求。每次要求输出 292 至 332 个 1 到 355 的整数。接口有别名时，可在「参考模型」查到对应的 ID 后填入。仅在本机对照 84 个模型打分，保存汇总。结果只表示库内相对证据，不能证明模型身份。
