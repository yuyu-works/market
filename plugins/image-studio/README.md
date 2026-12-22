在左侧的「生图」页里，用你自己的图片服务画图。

怎么用
1. 打开左侧的「生图」，点「添加图片服务」，填名称、地址、模型和 API 密钥。
2. 写下想要的画面，选好画幅、张数（1、2 或 4 张）和清晰度，点「生成」。
3. 核对弹出的确认卡。上面列着发给谁、用哪个模型、几张图、提示词和每一项设置。点「确认这一次」才会发出，90 秒没点就作废。
4. 画好的图出现在这一页。点开看原图，想留的另存到电脑上。

支持哪些服务
- 兼容 OpenAI 图片接口（images/generations）的服务，地址要是公网 HTTPS，直连，不走代理。
- 模型要直接返回图片数据（b64_json），gpt-image 系列都是这样。只给下载链接的服务暂时用不了：请求会照常发出，可能照样收费，图却取不回来。

费用
- 插件不收费，也不知道服务商怎么收费。每次请求都可能由服务商收费，以服务商的账单为准。
- 每一批都要你单独确认，不能设成一直允许。你拒绝、没理会，或者还在排队时就取消，请求都不会发出。
- 请求发出以后再点「停止」，服务商可能照样收费。
- 等结果时应用关了或者断线，这一批会写「结果待确认」。插件不会自己重发。「再来一批」是一次新的请求，可能再收一次费。

图片和密钥放在哪
- 画好的图在这台电脑上只留 15 分钟，到时间自动清掉。想留的请先另存。
- 地址和 API 密钥在鱼鱼 Code 的受保护窗口里填，密钥存进系统钥匙串，不同步。插件读不到它们。
- 最近 12 批的提示词和设置记在这台电脑上，方便你「复用」。

现在还不能
- 拿参考图改图、把图收进图库、把图带进会话、让智能体替你画。

需要鱼鱼 Code 0.2.7 或更新的版本。

In English: draw pictures on a page of their own in the left sidebar, with your own OpenAI-compatible image service. You confirm every paid request before it is sent. Finished pictures stay for 15 minutes, so save the ones you want to keep. The address and the API key stay on this computer. The model has to return the image data itself, as the gpt-image models do. Requires Yuyu Code 0.2.7 or later. README.en.md has the details.
