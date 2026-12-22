Generate images from a dedicated left-sidebar studio page using your own OpenAI-compatible image services, kept separate from your chat providers.

What is included now
This release provides the Images left-sidebar page and local image service management. You can add multiple image services on this computer, choose which one to use, edit or duplicate a service, set a default, disable, or remove one.

Local keys and offline saving
API keys are entered only inside Yuyu Code's secure dialog and saved in this computer's system keychain. Keys are never synced, never shown back to the plugin, and never written to logs or exports. Saving a service checks the public HTTPS address and model format offline with zero network requests. Changing one service address only asks for that service's key again without affecting other services, and removing a service keeps saved images.

Coming soon
Text-to-image generation, reference image editing, per-request cost confirmation, background jobs, and the local gallery will unlock automatically after updating Yuyu Code.

生图插件在左侧提供独立的「生图」页面，可单独配置多个图片服务，与聊天线路分开管理。当前版本提供左侧生图页面和本机图片服务列表：API 密钥只在鱼鱼 Code 的安全窗口中填写并保存在本机钥匙串，不同步、不回显，离线保存零网络请求，修改一项地址或删除服务不影响其他服务。文生图、参考图编辑、费用确认和本机图库将在后续更新中开放。
