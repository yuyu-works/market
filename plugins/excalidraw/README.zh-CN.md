在鱼鱼 Code 里查看 Excalidraw 白板，并在会话旁边直接画。

能做什么
- 在“文件”面板里打开 .excalidraw 文件时，直接显示图画，而不是 JSON。
- 会话旁边的标签页里有完整的编辑器：手绘风格、图形、箭头、文字和图片，和 Excalidraw 一样，边画边保存。
- 侧边面板 + 菜单里的“白板”会列出项目里的所有白板，也可以新建并命名。
- 和智能体一起画：让它把图写成 .excalidraw 文件，它写入时画面会跟着更新。双方都改了同一份时，由你决定保留哪一份。
- 导出为 PNG 或 SVG，保存在白板旁边，可以放进 README 或网页。

怎么设置
1. 安装后，在“文件”面板里打开 .excalidraw 文件。如果鱼鱼 Code 先显示了文本，请在文件顶部的菜单里选择“白板”。
2. 点“编辑”在标签页里打开，或者从侧边面板的 + 打开“白板”。

它可以做什么
它读取和写入你打开或新建的白板，以及导出的图片，位置在项目或会话的 worktree 里。它会在项目里查找 .excalidraw 文件。它不访问任何网站，需要的东西（包括字体）都已自带。

需要留意
- 编辑器不能联网，所以没有 Excalidraw 官网链接、共享素材库、实时协作和 Mermaid。
- 最大可以打开 30 MB 的白板，包括其中的图片。
- 中文、日文和韩文使用系统字体，不是手写体。

基于开源的 Excalidraw 编辑器（MIT）。随附内容的许可声明见 THIRD-PARTY-NOTICES.md。本插件不是 Excalidraw 团队制作的，也未获其背书。

导出时沿用白板文件名。如果已有 flow.excalidraw.png，新图片会依次保存为 flow.excalidraw-2.png、flow.excalidraw-3.png。SVG 也按此规则编号。

重新构建编辑器
在插件的 src 目录用 Node.js 24 依次运行 npm ci --ignore-scripts --legacy-peer-deps 和 npm run build。依赖版本由锁文件指定，许可原文取自 src/licenses。构建后可比对 sh.kettu/ui/app.js、sh.kettu/ui/app.css 和 THIRD-PARTY-NOTICES.md。
