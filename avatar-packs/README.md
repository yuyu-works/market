# Kettu 官方 Bot 头像包（`@kettu-labs`）

> [English](./README.en.md) · 简体中文 · [头像包规范（`SPEC.zh-CN.md`）](./SPEC.zh-CN.md) · [贡献指南](./CONTRIBUTING.md)

发布于 **Kettu Marketplace**（`@kettu-labs`）的官方 Bot 头像包源码与公开标准 —— 纯静态 Tier 1 视觉资产包（`avatars.json` + 静态净化 SVG / 256×256 WebP），支持完整的 **5 状态静态差分**（`idle`、`working`、`needs`、`paused`、`done`）。在侧边栏等常驻静止界面中，Kettu 会按 Bot 实时状态自动切换对应静态图，零脚本、零额外功耗且五端表现一致。

## 官方头像包目录

| 头像包 | 英文名 | 底色模式 | 角色数量 | 状态覆盖 | 许可证 |
| --- | --- | --- | --- | --- | --- |
| [折纸动物](./packs/origami) | Origami Animals | `tinted`（官方参考样板包，自动适配全部 8 色板） | 12 个（狐狸、猫头鹰、鲸鱼、海龟、企鹅、大象、兔子、小熊、小狮子、蜗牛、蝙蝠、小羊） | 完整 5 状态 | MIT |
| [几何萌团](./packs/pop-blobs) | Pop Blobs | `fullBleed`（极简高饱和扁平几何 SVG） | 12 个（小幽灵、青方圆、暖三角、珊瑚六边、钴蓝圆团、棉花云、青芽章鱼、晴空水滴、莓果水母、橘子石、鸢尾菱晶、曜石胶囊） | 完整 5 状态 | MIT |
| [毛绒萌团](./packs/plush-blobs) | Plush Blobs | `fullBleed`（256×256 柔绒质感 WebP） | 12 个（绒绒幽灵、青苔方枕、蜂蜜三角、珊瑚毛球、晴蓝绒球、软棉云团、抹茶章鱼、露珠绒滴、莓绒水母、杏橘绒石、紫绒菱晶、炭黑毛毡） | 完整 5 状态 | MIT |
| [线稿工坊](./packs/linecraft) | Linecraft Crew | `tinted`（自动适配 Kettu 全部 8 色板） | 6 个（架构师、审查员、发布官、哨兵、记录员、灵感机） | 完整 5 状态 | MIT |
| [像素小队](./packs/pixel-bots) | Pixel Bots | `fullBleed`（16×16 锐利像素画） | 6 个（终端猫、青蛙机、宇航狐、像素鸭、幽灵壳、便当机） | 完整 5 状态 | MIT |
| [软陶伙伴](./packs/clay-buddies) | Clay Buddies | `fullBleed`（柔光渐变软陶质感） | 6 个（麻薯、鹅卵石、小火苗、云朵、浆果、小行星） | 完整 5 状态 | MIT |
| [Fluent 3D 伙伴](./packs/fluent-3d) | Fluent 3D Crew | `fullBleed`（256×256 立体 3D WebP，基于 Microsoft Fluent Emoji） | 12 个（机器人、小狐狸、橘猫、小幽灵、猫头鹰、小章鱼、像素怪、独角兽、企鹅、熊猫、柴犬、青蛙） | 完整 5 状态 | MIT |
| [日系萌物](./packs/kawaii-buddies) | Kawaii Buddies | `tinted`（基于 React Kawaii 原生情绪 SVG，适配全部 8 色板） | 12 个（萌幽灵、团子猫、小星球、赛博仔、宇航员、小窗口、咖啡杯、冰淇淋、小书包、对话泡、文件夹、笔记页） | 完整 5 状态 | MIT |
| [极简线稿人](./packs/notionists) | Notionists Crew | `tinted`（CC0 手绘线稿人物与手势，适配全部 8 色板） | 12 个（极客、设计师、分析师、侦察员、撰稿人、策展人、架构师、运维官、研究员、构建者、领航员、导师） | 完整 5 状态 | CC0-1.0 |
| [Micah 现代插画](./packs/micah) | Micah Studio | `fullBleed`（Micah Lanier 现代扁平矢量插画人物与柔光底色） | 12 个（玛雅、里奥、克洛伊、山姆、佐伊、凯、妮娜、麦克斯、艾莉亚、奥马尔、露娜、芬恩） | 完整 5 状态 | CC-BY-4.0 |
| [极简几何脸](./packs/boring-beam) | Boring Beam | `fullBleed`（基于 Boring Avatars 的极简撞色几何笑脸 SVG） | 12 个（钴蓝笑脸、薄荷紫团、琥珀暖阳、莓果晴空、碧湖金光、鸢尾蜜桃、罂粟奶霜、棱镜青柠、橘子海军、三叶草、曜石晴蓝、兰花日光） | 完整 5 状态 | MIT |
| [手绘小人](./packs/open-peeps) | Open Peeps | `tinted`（Pablo Stanley 开源 CC0 手绘人物，适配全部 8 色板） | 12 个（艾莉亚、迪亚哥、小美、西奥、扎拉、托比亚斯、花奈、马特奥、克莱尔、德文、苏琪、菲利克斯） | 完整 5 状态 | CC0-1.0 |
| [潮流几何脸](./packs/facehash) | Facehash | `fullBleed`（基于 Facehash 的极简潮流几何脸 SVG，含 4 种标志眼型） | 12 个（炽橙、电蓝、薄荷、电紫、蜜黄、玫瑰、冰青、靛蓝、青柠、珊瑚、黑曜、兰紫） | 完整 5 状态 | MIT |
| [潮酷表情](./packs/fun-emoji) | Fun Emoji | `fullBleed`（Davis Uche 开源高饱和潮酷卡通表情 SVG） | 12 个（暖阳、泡泡糖、晴空、薄荷糖、珊瑚果、橘子汽水、薰衣草、奶油糖、海盐蓝、野莓、焦糖、青柠） | 完整 5 状态 | CC-BY-4.0 |

## 制作和发布你自己的头像包

头像包请放在你自己的仓库里，在 Kettu 的**市场 › 发布**用你自己的 `@handle` 发布。本仓库只放官方头像包，不接收外部 Pull Request。

- 阅读 [Bot 头像包规范（`SPEC.zh-CN.md`）](./SPEC.zh-CN.md) 与[参与说明](./CONTRIBUTING.zh-CN.md)。
- 把最小样板 [`templates/starter-pack`](./templates/starter-pack) 复制到你的仓库里，在它的基础上制作。
- 本地运行一键校验脚本自检合规性：

```bash
node scripts/validate.mjs path/to/your-pack
```

## 在 Kettu 中使用

- **市场安装**：打开 **Marketplace › Discover › 外观（Appearance）› Bot 头像** 一键安装，支持多套头像包同时叠加，在新建 Bot 或 Bot 设置里自由混选。
- **本地目录安装**：打开 **Marketplace › Installed › 外观（Appearance）**，点击「从文件夹安装」指向 `packs/` 下任意目录即可。
