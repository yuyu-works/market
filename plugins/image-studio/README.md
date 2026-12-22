Generate images from a dedicated left-sidebar studio page using your own OpenAI-compatible image endpoints, separately from your chat providers.

What Step 1 includes
This first milestone provides the Platform 2 plugin manifest, the Images left-sidebar page, and host-managed image service profiles with local keychain credentials. You can add multiple image services on this host, switch which service is selected, edit or duplicate profiles, set a default, disable, or remove a profile.

Local keys and offline saving
API keys are entered only inside the host protected dialog and sealed in this host system keychain. Keys are never synced, never shown back to the plugin script, and never included in logs or exports. Saving a profile checks public HTTPS address and model formatting locally with zero network requests. Changing one profile address only asks to re-enter that profile key without affecting other profiles, and deleting a profile keeps saved artwork.

What comes next
Text-to-image, reference image editing, per-request cost confirmation, background jobs, and the local gallery arrive in Step 2 once host job and media capabilities are available.

生图插件在左侧提供独立的「生图」整页，可为图片接口单独配置多个服务，与聊天线路隔离。第 1 步提供第二版插件清单、左侧整页、图片服务配置列表与本机钥匙串密钥管理：API 密钥只在宿主受保护窗口填写且不同步，离线保存零网络请求，修改某一项地址或删除配置不影响其他配置。文生图、图生图、费用确认、任务和本机图库将在第 2 步接入。
