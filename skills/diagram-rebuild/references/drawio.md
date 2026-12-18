# draw.io 文件写法

`.drawio` 是 XML。下面是能直接打开的最小例子：一个泳道、两个节点、一条绑好的连线。

```xml
<mxfile host="app.diagrams.net">
  <diagram id="p1" name="第 1 页">
    <mxGraphModel dx="800" dy="600" grid="1" gridSize="10" page="1" pageWidth="827" pageHeight="1169" math="0">
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>
        <mxCell id="lane" value="下单" style="swimlane;startSize=30;html=1;" vertex="1" parent="1">
          <mxGeometry x="40" y="40" width="400" height="200" as="geometry"/>
        </mxCell>
        <mxCell id="a" value="校验库存" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#eef4fb;strokeColor=#4a78b0;" vertex="1" parent="lane">
          <mxGeometry x="30" y="70" width="120" height="60" as="geometry"/>
        </mxCell>
        <mxCell id="b" value="有货？" style="rhombus;whiteSpace=wrap;html=1;" vertex="1" parent="lane">
          <mxGeometry x="230" y="60" width="120" height="80" as="geometry"/>
        </mxCell>
        <mxCell id="e1" value="完成" style="edgeStyle=orthogonalEdgeStyle;html=1;endArrow=block;" edge="1" parent="lane" source="a" target="b">
          <mxGeometry relative="1" as="geometry"/>
        </mxCell>
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>
```

- `id` 为 `0` 和 `1` 的两个单元必须有。其余 `id` 不能重复，用能看懂的短名字。
- 子节点的坐标相对父节点：`parent` 是泳道时，从泳道左上角算起。
- 连线靠 `source` 和 `target` 绑定。要固定从哪一侧进出，加 `exitX=1;exitY=0.5;entryX=0;entryY=0.5;`。需要拐点时在 `mxGeometry` 里放 `<Array as="points"><mxPoint x="200" y="120"/></Array>`。
- 文字放在 `value` 里，`&`、`<`、`"` 要转义；换行写 `&lt;br&gt;`，同时保留 `html=1`。
- 常用形状：`rounded=1` 圆角框，`ellipse` 椭圆，`rhombus` 菱形，`shape=cylinder3` 数据库，`shape=document` 文档，`shape=parallelogram` 平行四边形，`text` 纯文字。
- 虚线 `dashed=1`，无箭头 `endArrow=none`，双向再加 `startArrow=block`。

写完先用 XML 解析器读一遍，再检查每个 `source`、`target`、`parent` 都指向存在的 `id`。装了 draw.io 桌面版时，用它的命令行导出检查：`drawio -x -f png -o out.png 文件.drawio`（macOS 上程序在 `/Applications/draw.io.app/Contents/MacOS/draw.io`）。
