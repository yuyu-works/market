# Kettu Bot 头像包规范（`format: 1`）

> [English](./SPEC.md) · 简体中文

本规范定义了 **Kettu Bot 头像包（`kind: "avatar-pack"`）** 的官方标准。头像包属于纯静态 Tier 1 视觉资产包，支持通过 Kettu Marketplace、GitHub 仓库、本地文件夹或 `.zip` 压缩包一键安装。

## 1. 设计理念

- **零脚本、Tier 1 安全边界**：包内只允许清单文件 `avatars.json`、可选说明文档（`README.md`、`LICENSE`）以及静态图片（`.svg`、`.webp`、`.png`）。禁止任何 JavaScript、SMIL（`<animate>`）或外网资源引用。
- **双层渐进常驻动效**：Kettu 对 **32 px 及以上**的 Bot 头像（含侧边栏 Bot 行、Bot 资料头与卡片）开启流畅常驻动效，**24 px 及以下**保持静止，并在窗口失焦、页面隐藏、滚出视口或开启「减弱动态效果」时自动暂停：
  1. **静态 5 态层（零门槛）**：只需绘制 1–5 张状态静态图（`idle`、`working`、`needs`、`paused`、`done`），Kettu 客户端自动为其叠加柔和的弹性呼吸、工作律动、待处理轻跳与平滑状态过渡。
  2. **声明式骨骼层（`rig`，可选精品动效）**：在保持 `format: 1` 与静态 `states` 兜底的前提下，角色条目可附带零脚本纯 JSON `rig` 字段（及可选 `assets/` 透明图层贴图），实现 60fps 关节摆动、五官连续形变与弹簧角标动画；旧客户端与未升级移动端自动忽略 `rig` 回退静态图，零报错、零裂图。
- **多包叠加与卸载安全**：用户可同时安装多套头像包并在不同 Bot 间自由混选；选中角色时 Kettu 会将该角色的 1–5 张状态图（以及自包含的 `avatar-rig.json` 与透明图层副本）落盘复制到 Bot 自身目录，日后卸载头像包或跨机迁移 Bot 均不会裂图。

## 2. 目录结构

```text
my-avatar-pack/
├── avatars.json          # 必填：头像包清单（format: 1）
├── README.md             # 可选：市场详情页简介
├── LICENSE               # 可选：推荐附带宽松开源协议文本
└── assets/               # 必填：全部图片资产必须位于 assets/ 内
    ├── hero-idle.svg
    ├── hero-working.svg
    ├── hero-needs.svg
    ├── hero-paused.svg
    └── hero-done.svg
```

除顶层 `avatars.json`、可选 `README.md` / `LICENSE`（或 `LICENSE.txt`）及 `assets/` 目录内图片外，不允许包含其他文件；拒绝符号链接、绝对路径与 `..` 路径穿越。

## 3. 清单结构（`avatars.json`）

```json
{
  "format": 1,
  "id": "my-pack",
  "version": "1.0.0",
  "name": "My Pack",
  "description": "One-line summary shown in Marketplace cards.",
  "locales": {
    "zh-CN": {
      "name": "我的头像包",
      "description": "展示在市场卡片上的一句话简介。"
    }
  },
  "license": "MIT",
  "avatars": [
    {
      "id": "hero",
      "name": { "en": "Hero", "zh-CN": "主角" },
      "mode": "tinted",
      "defaultPalette": "indigo",
      "states": {
        "idle": "assets/hero-idle.svg",
        "working": "assets/hero-working.svg",
        "needs": "assets/hero-needs.svg",
        "paused": "assets/hero-paused.svg",
        "done": "assets/hero-done.svg"
      }
    }
  ]
}
```

### 顶层字段

| 字段 | 是否必填 | 规则说明 |
| --- | --- | --- |
| `format` | 必填 | 固定为 `1`。 |
| `id` | 必填 | `^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$`（2–48 位小写字母、数字和连字符）；在本仓库提交时需与 `packs/` 下的目录名一致。 |
| `version` | 必填 | 标准 SemVer 版本号（如 `1.0.0`），发布至市场时需与发布版本一致。 |
| `name` | 必填 | 单行名称（≤ 80 字符）或语言映射 `{ "en": "...", "zh-CN": "..." }`。 |
| `description` | 推荐 | 单行简介（≤ 120 字符）或语言映射。 |
| `locales` | 可选 | 按 BCP-47 语言代码（如 `"zh-CN"`）提供 `{ "name"?: string, "description"?: string }` 本地化展示。 |
| `license` | 推荐 | SPDX 协议标识（如 `MIT`、`Apache-2.0`、`CC0-1.0`、`CC-BY-4.0`）。 |
| `avatars` | 必填 | 包含 **1 – 24** 个角色对象。数组中的**前 4 个角色**将展示在 Marketplace 卡片的 4 连预览条上。 |

### 角色字段（`avatars[]`）

| 字段 | 是否必填 | 规则说明 |
| --- | --- | --- |
| `id` | 必填 | 包内唯一，正则 `^[a-z0-9](?:[a-z0-9_-]{0,46}[a-z0-9])?$`。 |
| `name` | 必填 | 单行名称（≤ 48 字符）或双语映射 `{ "en": "...", "zh-CN": "..." }`。 |
| `mode` | 必填 | `"tinted"`（透明套色）或 `"fullBleed"`（全画幅），详见第 5 节。 |
| `defaultPalette` | 可选 | 仅用于 `"tinted"` 模式，可选：`fox`、`slate`、`sage`、`indigo`、`amber`、`rose`、`cyan`、`plum`。 |
| `states` | 必填 | 5 状态图片相对路径映射（必须位于 `assets/` 内）。`idle` **必填**，其余 4 态可选。 |
| `rig` | 可选 | 零脚本纯 JSON 声明式骨骼动效描述（`v: 1`，单角色 ≤ 28 KB），支持关节 `body`/`parts`、连续形变五官 `face`（`pill-morph`/`felt-morph`/`dual-arc`/`pixel-face`）与弹簧 `accents`；引用的 `sprite` 贴图须为 `assets/` 内的合法方形 PNG/WebP/SVG。 |

## 4. 5 状态差分语义与视觉设计指南

| 状态槽位 | 是否必填 | 触发时机 | 缺省回退 | 静态视觉设计建议 |
| --- | --- | --- | --- | --- |
| `idle` | **必填** | 空闲静止、选择器缩略图、旧客户端兜底 | — | 舒展居中的标准姿态、清晰轮廓、自然眼神 |
| `working` | 推荐 | Bot 正在执行一个或多个任务 | 回退 `idle` + 原生运行指示 | 明确动态定格姿态（展翅/前倾/专注眼神）+ 右上角克制的思考点或节奏星点 |
| `needs` | 推荐 | 等待用户审批、确认或回复 | 回退 `idle` + 原生橙色角标 | 睁大警觉双眼、抬头/竖耳/歪头姿态 + 右上角清晰提示圆点或菱标 |
| `paused` | 推荐 | Bot 已暂停 | 回退 `idle` + 变灰 + `z` 角标 | 收拢/下沉打盹姿态 + 闭合睡眼 + 轻盈小 `z`（Kettu 暂停时会自动叠灰度） |
| `done` | 推荐 | 任务刚结束时的短暂完成反馈 | 回退 `idle` + 绿色勾标 | 轻跃庆祝姿态 + 弯弯笑眼或俏皮眨眼 + 轻量完成星点 |

### 安全区与三档尺寸可读性

- **26% 圆角裁切**：Kettu 统一以 **26% 圆角方块（squircle）** 裁切 Bot 头像，请将主体与五官保持在画面 **12%–88%** 安全区内，避免边缘被裁切。
- **避让左上角原生角标**：在 **28 px 及以上**非侧边栏场景下，Kettu 会在 **左上角（`7.5%–26.5%`）** 叠加克制的原生状态角标（确保高优审批信号不被艺术画风遮挡）。因此自定义状态提示元素（思考三点、提醒圆点、`z`、星点）请统一放在 **右上角**。
- **三档尺寸实检**：发布前建议同时检查 **56 px**（Bot 资料头）、**36–38 px**（侧边栏常驻行）和 **22–24 px**（会话/列表小标）在浅色与深色界面下的辨识度。

## 5. 底色适配模式（`tinted` vs `fullBleed`）

### `tinted`（透明底 + 联动 Kettu 8 色板）

适合透明底矢量插画、折纸或线稿角色，选用后可在 Kettu 中自由切换 8 套官方底色（自动适配浅色与深色主题）：

| 色板名 | 浅色底色（`bg`） | 深色底色（`bg`） | 标准折纸主色（`paper`） |
| --- | --- | --- | --- |
| `fox` | `#fff0e8` | `#362219` | `#fa5615` |
| `slate` | `#eff1f5` | `#252a32` | `#5d6e84` |
| `sage` | `#eaf4ee` | `#1c2e24` | `#2e9e64` |
| `indigo` | `#eef0ff` | `#22253a` | `#4f5be6` |
| `amber` | `#fdf5e4` | `#312819` | `#f2a516` |
| `rose` | `#fdeef2` | `#361f27` | `#e8457a` |
| `cyan` | `#e8f5f8` | `#192d33` | `#169cb8` |
| `plum` | `#f5effa` | `#2c2136` | `#9455d0` |

> 提示：如果角色包含深色描边或深色块，建议保留浅色主体填充或外发光描边，确保在深色底板（`#192d33`–`#362219`）上依然清晰。参考样板：[`packs/origami`](./packs/origami)、[`packs/linecraft`](./packs/linecraft)。

### `fullBleed`（全画幅自带背景）

适合自带柔和纯色背景、渐变、像素场景或毛绒质感的完整画面，铺满圆角方块且不叠调色板底色。参考样板：[`packs/pop-blobs`](./packs/pop-blobs)、[`packs/plush-blobs`](./packs/plush-blobs)、[`packs/pixel-bots`](./packs/pixel-bots)、[`packs/clay-buddies`](./packs/clay-buddies)。

## 6. 硬性技术上限与安全红线

| 校验项 | 硬性限制 |
| --- | --- |
| 单包角色数 | **1 – 24 个** |
| 单包文件总数 | **≤ 150 个** |
| 单包总体积 | **≤ 5 MiB** |
| `avatars.json` 体积 | **≤ 128 KB** |
| 单张图片体积 | **≤ 128 KB** |
| 支持图片格式 | `.svg`、`.webp`、`.png` |
| 位图尺寸（`.png` / `.webp`） | **正方形（宽 = 高），128–1024 px**（推荐 **256×256 px**） |

### SVG 静态净化规则

所有 `.svg` 文件在本地安装与市场上架时都会经过自动静态检查，**严禁**包含：
- `<!DOCTYPE>` 或 `<!ENTITY>` 声明
- `<script>`、`<foreignObject>`、`<iframe>`、`<object>`、`<embed>`、`<audio>`、`<video>`、`<animate>`、`<set>`
- 任何内联事件属性（如 `onload=`、`onclick=`）
- `javascript:` 或 `vbscript:` 协议
- 指向外部网络或本地路径的 `href`、`xlink:href` 或 `url(...)`（仅允许同文件 `#id` 引用与标准 W3C SVG/XLink `xmlns` 声明）

### 品牌与许可证红线

- **禁止使用各 Agent 厂商商标**：请勿将模型/CLI 厂商 Logo 做成 Bot 头像，避免与执行 Agent 身份混淆。
- **允许商用的宽松协议**：提交至本仓库或公开上架的头像包须为原创或合规授权作品，并采用允许商用的宽松开源协议（如 `MIT`、`Apache-2.0`、`CC0-1.0`、`CC-BY-4.0`），不接收限非商用或侵权素材。

## 7. 本地一键自检

使用 Node.js 20+ 可对任意本地头像包目录执行完整规范校验：

```bash
node scripts/validate.mjs path/to/your-pack
```

校验逻辑与 Kettu 客户端及 Marketplace 服务端规则保持一致。
