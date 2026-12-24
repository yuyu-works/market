# 参与 Kettu 官方 Bot 头像包

[English](./CONTRIBUTING.md)

这个仓库只放 Kettu 团队自己维护的官方 Bot 头像包（`@kettu-labs`），**不接收团队以外的 Pull Request**。

你做的 Bot 头像包请放在自己的仓库里：代码归你管，什么时候发新版本由你定，并用你自己的 `@handle` 发布到 Kettu 市场。

## 发布你自己的 Bot 头像包

1. 为它建一个 GitHub 仓库。一个仓库可以放几个，每个各占一个文件夹。
2. 按[Bot 头像包规范](./SPEC.zh-CN.md)制作。
3. 在 Kettu 里登录，打开**市场 › 发布**，选头像包所在的文件夹或 `.zip`。
4. Kettu 会先检查文件，并让你看到条目页的样子，你确认后才会提交。头像包通过检查就会上架。

体积上限和检查内容见[发布指南](https://www.kettu.sh/zh-CN/docs/marketplace/publishing/)。

```bash
# 1. 把最小样板复制到你自己的仓库
cp -R templates/starter-pack ../my-pack

# 2. 编辑 avatars.json，替换 assets/*.svg（或 .webp / .png）
#    只有 idle 必填；补齐 working、needs、paused、done，Bot 的表情会更生动。

# 3. 检查
node scripts/validate.mjs ../my-pack
```

### 发布前看一遍

- **检查通过**：`node scripts/validate.mjs` 以状态码 `0` 退出，没有报错。
- **两种语言**：头像包的名称、简介和角色名尽量同时写 `en` 和 `zh-CN`。
- **状态分得清**：在浅色和深色下，分别看 **36 px**（侧边栏）和 **56 px**（Bot 资料）的 5 种状态。
- **左上角留空**：自己画的状态标记放右上角，不要挡住 Kettu 左上角的状态标（`>= 28 px`）。
- **素材可以分享**：原创，或按 `MIT`、`Apache-2.0`、`CC0-1.0`、`CC-BY-4.0` 正确署名，不含 AI 厂商的标志。

## 在官方 Bot 头像包的基础上改

你可以复制官方头像包，在它的基础上改，按那一套自己的许可证来，[README](./README.zh-CN.md) 的表格里有写。请保留许可证和版权声明，并换上你自己的名字和图标：Kettu 的名称和标志归 KettuAI 所有。

## 反馈问题和建议

- **问题和建议**：用任意语言提 [Issue](https://github.com/KettuAI/avatar-packs/issues)。报问题时请写清做了什么、出现了什么，以及 Kettu 版本和系统。
- **安全问题**：请通过 GitHub Security Advisories 私下报告，不要写在公开的 Issue 里。
- **行为准则**：请遵守 [KettuAI 行为准则](https://github.com/KettuAI/.github/blob/main/CODE_OF_CONDUCT.md)。
