Open Start Pelican Test in Search or the conversation pane. Ask for a pelican riding a bicycle in English or Chinese, generate a random bird, scene and vehicle or write your own prompt. Reuse the seed and language to repeat a random prompt. All samples in a run use the same prompt. Compare two or three targets or low and high effort on one compatible API.

Set up to three APIs on the plugin page. Enter a base URL, protocol and model ID. Use only the secret field for keys. Replace the key when changing providers. Review the destination before sending. A connection test uses one request capped at 16 tokens.

1.1.1 allows HTTPS on port 443 at https://api.openai.com/v1, https://api.anthropic.com/v1, https://generativelanguage.googleapis.com/v1beta and https://openrouter.ai/api/v1. Path prefixes are preserved. Other hosts, IPs and ports are disabled without remapping.

Direct connections filter loopback, private and link-local DNS results. A proxy handles its own DNS, which the plugin cannot inspect. Updating may require approval of these domain permissions.

List signed-in agent IDs separated by commas. The official CLI handles login. Agents use their saved model and effort. An agent may make multiple model calls. The plugin polls for up to ten minutes and reads the first turn of its own scratch sessions only. Limits are 10 starts per 24 hours and 24 KiB per turn. Exact token usage and output caps are unavailable.

Charges may apply. API calls run sequentially with a 60 s timeout and 256 KiB reply limit, without retries or failover. Refresh Results for progress. Cancelling drops pending replies and stops the queue. Sent requests may still cost money. An active agent turn will finish unless stopped in the sidebar. It may use tools, edit files and incur charges.

Only sanitized static SVG is shown. Copy large drawings in parts or attach them via @. Up to 12 results share 256 KiB locally. Excess artwork expires on unload. Agent history is separate. Missing usage or a model alias may trigger a hint. These hints cannot establish model quality. No telemetry.

在搜索中选「开始鹈鹕测试」，或打开会话旁的面板。可用中英文经典题、带种子的随机题或自定义题，同题对比两三个目标，或对比同一接口的高低推理。到插件页设置最多三个 HTTPS 接口，密钥只填在密钥栏。换地址时请更换密钥。也可用英文逗号列出已登录的本机智能体 ID。订阅登录由官方 CLI 处理，沿用智能体的模型和推理设置，可能调用工具或多次请求模型。

1.1.1 仅支持 HTTPS 443 端口，可填 https://api.openai.com/v1、https://api.anthropic.com/v1、https://generativelanguage.googleapis.com/v1beta 或 https://openrouter.ai/api/v1，保留路径前缀。其他已保存的域名、IP 地址和自定义端口无法用于绘图、试连或指纹检测，插件不会自动改填。直连时客户端会过滤 DNS 解析结果中的本机、内网和链路本地地址。使用代理时由代理解析，插件无法校验代理的解析结果。从 1.1.0 更新时可能需要确认新域名权限。

每次需确认地址和费用，试连只发一次，最多 16 token。接口单次限 60 秒，回复上限 256 KiB。智能体每 24 小时最多启动 10 次，每轮读取前 24 KiB，最多等约 10 分钟。任务按顺序运行，不重试、不切换账号。刷新查看进度。取消队列会停止后续请求，已发出的仍可能计费。已经开始的那一轮会跑完，期间智能体仍可能调用工具、修改文件和产生费用。如需中止，请在侧栏停止该会话。最多保留 12 条本地记录，超出 256 KiB 的图仅临时保留。图经过清洗，可分段复制或用 @ 选择后带到会话。诊断提示仅供参考。

Model fingerprint
Choose Detect model fingerprint in Search, review an API target and confirm 1, 3 or 5 rounds (3, 9 or 15 requests). Each asks for 292–332 integers from 1 to 355. For a gateway alias, pick the matching ID from Reference IDs and enter it in the form. No agent sessions are used. The offline scorer compares three independent replies per round. Scores are relative to the 84 known models, never proof of identity. The same reference must lead every round at 80% or more for a resemblance. A mismatch also requires three or more rounds and the claimed reference below 5% in each. Otherwise the result is inconclusive. Only summaries are saved.

Based on Ikaleio/dubias (https://github.com/Ikaleio/dubias), MIT, Copyright (c) 2026 xqy2006. See LICENSE.dubias. The JS scorer and templates follow sdk/go at e6a18949. The offline bank and detector are from dbd87fdc.

在搜索里选「检测模型指纹」，仅支持接口。选择 1、3 或 5 轮，共 3、9 或 15 次请求。每次要求输出 292 至 332 个 1 到 355 的整数。接口有别名时，可在「参考模型」查到对应的 ID 后填入。仅在本机对照 84 个模型打分，保存汇总。结果只表示库内相对证据，不能证明模型身份。
