# 鱼鱼 Code 原生插件

[鱼鱼 Code](https://code.anzhiyu.com) 两个原生插件的源码：

- **灵动岛**（`dynamic-island/`，macOS）：在刘海、药丸屏或菜单栏中间显示会话进度、卡住提醒和套餐额度，审批直接在上面点。用 Swift 写的。
- **远程桌面**（`remote-desktop/`，macOS 和 Windows）：把电脑屏幕串流到配对的手机上，再把手机上的键盘、鼠标和输入法输入传回电脑。用 Rust 写的，macOS 上另有一个 Swift 桥。

鱼鱼 Code 在用户装上插件时下载编译好的二进制。这里的代码改自 Kettu 的 [KettuAI/plugins](https://github.com/KettuAI/plugins)，来源和改动见 `NOTICE.md`。两个程序分别叫 `yuyu-island` 和 `yuyu-remote-desktop`。为保持兼容，插件 ID（`sh.kettu.*`）、协议标识和环境变量名保持不变。

## 编译和测试

灵动岛要 macOS、Node.js 22 和 Xcode 命令行工具。远程桌面还要 Rust stable；在 Windows 上要 MSVC 生成工具，编 macOS 的通用二进制要装 `aarch64-apple-darwin` 和 `x86_64-apple-darwin` 两个目标。

```sh
# 灵动岛
node --test test/dynamic-island.test.mjs
node dynamic-island/test.mjs
node dynamic-island/build.mjs dynamic-island/out --universal --name yuyu-island-darwin-universal

# 远程桌面
(cd remote-desktop && cargo test --workspace)
node remote-desktop/build.mjs remote-desktop/out
KETTU_RD_BIN=remote-desktop/out/yuyu-remote-desktop \
  node --test test/remote-desktop.test.mjs test/remote-desktop-notices.test.mjs
```

鱼鱼 Code 发的二进制会签名、公证，并附上签过名的频道清单；自己编的只适合在本机测试。

## 许可

两个插件都按 AGPL-3.0-only 发布（`LICENSE`）。

远程桌面从源码编译思科的 OpenH264（BSD-2-Clause），静态链接进二进制。OpenH264 和所用 Rust crate 的许可都在 `remote-desktop/THIRD_PARTY_NOTICES.md`，二进制运行 `yuyu-remote-desktop --licenses` 也会打印出来。灵动岛里几个智能体标志的许可在 `dynamic-island/assets/MARKS-LICENSES.txt`。

## 问题和改动

问题请提 Issue。代码以 [yuyu-works/market](https://github.com/yuyu-works/market) 的 `plugins/` 为准，这里随每次发版更新。

## English

The source of Yuyu Code's two native plugins: Dynamic Island (`dynamic-island/`, macOS, Swift) and Remote Desktop (`remote-desktop/`, macOS and Windows, Rust). They are modified from Kettu's [KettuAI/plugins](https://github.com/KettuAI/plugins); see `NOTICE.md`. The commands above build and test them. Both are licensed under AGPL-3.0-only. Remote Desktop links in OpenH264, compiled from source; its BSD-2-Clause license and those of the Rust crates are in `remote-desktop/THIRD_PARTY_NOTICES.md`, which `yuyu-remote-desktop --licenses` prints. This repository follows `plugins/` in [yuyu-works/market](https://github.com/yuyu-works/market) and is updated with each release; issues are welcome.
