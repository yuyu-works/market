<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/lockup-horizontal-dark.svg">
    <img src="./assets/lockup-horizontal.svg" alt="Kettu" width="280">
  </picture>
  <br>
  Themes 配色主题库
</h1>

<p>
  <a href="#内置与社区主题"><img src="https://img.shields.io/badge/%E7%B2%BE%E9%80%89%E4%B8%BB%E9%A2%98-7%20%E6%AC%BE-fa5615?style=flat-square&labelColor=3f3f46" alt="7 款精选主题"></a>
  <a href="https://github.com/KettuAI/themes/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/KettuAI/themes/ci.yml?branch=main&label=CI&style=flat-square&labelColor=3f3f46" alt="CI 状态"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/KettuAI/themes?label=%E8%AE%B8%E5%8F%AF%E8%AF%81&style=flat-square&labelColor=3f3f46&color=71717a" alt="MIT 许可证"></a>
</p>

<h3>为你的 Kettu 工作台精选的配色方案。</h3>

<p>
  <b>Kettu</b> 官方与社区配色主题库 —— 在 <b>设置 › 外观 › 浏览主题</b> 中一键安装，<br>
  内置浅色与深色双模式以及配套的 Shiki 代码高亮配色。
</p>

<p>
  <a href="#内置与社区主题"><b>浏览主题</b></a> ·
  <a href="#制作新主题">制作主题</a> ·
  <a href="https://github.com/KettuAI/Kettu">桌面端</a> ·
  <a href="https://www.kettu.sh/zh-CN/">官网</a> ·
  <a href="https://www.kettu.sh/zh-CN/docs/">文档</a> ·
  <a href="https://kettu.sh/discord">Discord</a> ·
  <a href="https://t.me/KettuAI">Telegram 群</a> ·
  <a href="https://www.kettu.sh/zh-CN/community/">交流群</a> ·
  <a href="./README.en.md">English</a>
</p>

</div>

本仓库存放 [Kettu](https://github.com/KettuAI/Kettu) 的官方与社区配色主题。打开 Kettu 的 **设置 › 外观 › 浏览主题** 即可一键预览与安装，也可以通过 **从文件安装…** 导入任意主题 JSON 文件。

<a id="内置与社区主题"></a>

## 内置与社区主题

| 主题                                   | 变体            | 可配置项                                                | 作者                                                             | 许可证 |
| :------------------------------------- | :-------------- | :------------------------------------------------------ | :--------------------------------------------------------------- | :----- |
| [Catppuccin](themes/catppuccin.json)   | Latte 与 Mocha  | 深色风味（Mocha / Macchiato / Frappé）、强调色          | [Catppuccin](https://github.com/catppuccin/catppuccin)           | MIT    |
| [Gruvbox](themes/gruvbox.json)         | 浅色与深色      | 背景对比度（柔和 / 标准 / 高对比）、强调色              | [Pavel Pertsev](https://github.com/morhetz/gruvbox)              | MIT    |
| [Nord](themes/nord.json)               | 浅色与深色      | 强调色（冰霜 / 冰川 / 极光 / 琥珀）、更深的极夜背景     | [Arctic Ice Studio](https://github.com/nordtheme/nord)           | MIT    |
| [Paper](themes/paper.json)             | 浅色与深色      | 纸面色调、墨水强调色、舒展阅读行距                      | [Kettu](https://github.com/KettuAI/Kettu)                        | MIT    |
| [Rosé Pine](themes/rose-pine.json)     | Dawn 与 Main    | 深色变体（Main / Moon）、强调色                         | [Rosé Pine](https://github.com/rose-pine/rose-pine-theme)        | MIT    |
| [Solarized](themes/solarized.json)     | 浅色与深色      | 增强正文对比度、强调色                                  | [Ethan Schoonover](https://github.com/altercation/solarized)     | MIT    |
| [Tokyo Night](themes/tokyo-night.json) | Light 与 Night  | 深色变体（Night / Storm）、霓虹强调色                   | [enkia](https://github.com/tokyo-night/tokyo-night-vscode-theme) | MIT    |

Paper 是 Kettu 经典的暖纸色调主题（正文与标题采用 Source Serif 4，界面采用 Inter）；其余主题均忠实保留原色板配色，并对对比度低于 4.5:1 的文字色做同色相明暗微调以确保清晰可读（Solarized 默认保留原始正文色调，因此 Kettu 会在卡片上标注对比度提示，同时提供 **增强正文对比度** 开关以便一键达到 WCAG AA 标准）。

<a id="制作新主题"></a>

## 制作新主题

1. 在 Kettu 中打开 **设置 › 外观**，点击任意主题菜单中的 **导出…**，导出完整的颜色变量模板。
2. 修改 `name`、`author`、`version`、`license`、`source` 及浅/深色配色，并在各变体的 `code` 字段中指定对应的 [Shiki 代码高亮主题](https://shiki.style/themes)。
3. 使用 **从文件安装…** 在本地试装检查（对比度不足 4.5:1 的色值会在卡片上提示）。
4. 在你自己的 GitHub 仓库里保存为 `theme.json`。
5. 从你自己的 GitHub 仓库发布：在 Kettu 里打开**市场 › 发布**，选 **GitHub 仓库**，填上地址。本仓库不接收新主题，也不接收外部 Pull Request，详见[参与说明](./CONTRIBUTING.zh-CN.md)。

你发布的主题需采用允许使用与分发的开源许可证，并在 `author` 与 `source` 中标明配色原作者。更新主题时请递增 `version`，以便 Kettu 向已安装用户推送更新。

## 主题格式说明

```json
{
  "kettuTheme": 2,
  "name": "Nord",
  "author": "Arctic Ice Studio",
  "version": "1.1.0",
  "license": "MIT",
  "source": "https://github.com/nordtheme/nord",
  "description": "Arctic, north-bluish color palette with Snow Storm light and Polar Night dark.",
  "options": [
    {
      "id": "deep-night",
      "type": "toggle",
      "label": { "en": "Deep Polar Night", "zh-CN": "更深的极夜背景" },
      "default": false,
      "whenTrue": { "dark": { "colors": { "bg-app": "#242933" } } }
    }
  ],
  "light": {
    "code": "github-light-default",
    "colors": { "bg-app": "#eceff4" }
  },
  "dark": { "code": "nord", "colors": { "bg-app": "#2e3440" } }
}
```

- 支持 `kettuTheme: 1`（基础配色与字体）与 `kettuTheme: 2`（新增可选的 `description`、数值 `tokens` 以及声明式 `options`）。
- `options`（每个主题最多 8 项）支持 `choice`（可附色点 `swatch`）、`toggle` 与 `range` 三类控件，Kettu 会在 **Marketplace › 已安装 › 主题** 的主题主页中自动渲染。
- 某个变体省略的颜色变量会自动回退到 Kettu 默认值。
- `fonts`（浅深色共用）可为 `ui`、`prose`、`heading`（format 2）与 `code` 指定字体：`system`、`inter`、`source-serif-4` 或 `jetbrains-mono`（`code` 仅支持 `system` 或 `jetbrains-mono`）。
- 颜色仅支持十六进制、`rgb()`、`hsl()`、`oklch()`、`oklab()` 或 `transparent`（不支持 `var()` 或颜色关键字）。
- 单个文件大小上限为 256 KB。

`index.json` 记录了每个主题的 ID、元信息、路径、SHA-256 校验值与预览色块，Kettu 在安装前会自动校验文件 SHA-256。

## 开源生态

| 仓库                                                            | 说明                                                                 |
| :-------------------------------------------------------------- | :------------------------------------------------------------------- |
| [**KettuAI/Kettu**](https://github.com/KettuAI/Kettu)           | 桌面工作台（macOS、Windows、Linux）、服务端无头 Daemon 与 Web 客户端 |
| [**KettuAI/ios**](https://github.com/KettuAI/ios)               | 原生 SwiftUI iPhone & iPad 应用（iOS 18+）                           |
| [**KettuAI/android**](https://github.com/KettuAI/android)       | 原生 Kotlin & Jetpack Compose Android 应用（Android 8.0+）           |
| [**KettuAI/relay**](https://github.com/KettuAI/relay)           | 轻量级 Go 自建中继服务（`kettu-relay`），用于端到端加密远程连接      |
| [**KettuAI/plugins**](https://github.com/KettuAI/plugins)       | 发布于 Kettu Marketplace（`@kettu-labs`）的官方沙箱插件源码          |
| [**KettuAI/workflows**](https://github.com/KettuAI/workflows)   | 发布于 Kettu Marketplace 的官方多 Agent 工作流模板                   |
| [**KettuAI/themes**](https://github.com/KettuAI/themes)         | 官方与社区配色主题库 —— _本仓库_                                     |

## 社区与参与贡献

- **问题与建议**：欢迎用任意语言提交 [Issue](https://github.com/KettuAI/themes/issues/new)。本仓库不接收外部 Pull Request，详见[参与说明](./CONTRIBUTING.zh-CN.md)。
- **用户交流群**：加入 [Discord（`kettu.sh/discord`）](https://kettu.sh/discord)、[Telegram 群（`@KettuAI`）](https://t.me/KettuAI)，或访问 [kettu.sh/zh-CN/community](https://www.kettu.sh/zh-CN/community/) 获取最新微信交流群二维码。

## 许可证

本仓库文件采用 [MIT 许可证](./LICENSE)。各配色方案的版权与原许可归原作者所有，详见 [NOTICE.md](./NOTICE.md)。
