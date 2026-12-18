---
name: release-notes
description: Write user-facing release notes from a Git range, checking the final diff for reversions and upgrade steps.
license: MIT
metadata:
  author: yuyu-works
---

# 发布说明

用于把两个版本之间的提交整理成用户看得懂的更新说明。只交文稿，不发版。

1. 确认读者、发布渠道、上次已发布的引用和本次目标。用 `git rev-parse --verify` 核实两端，记下提交号。基线不明就先确认，不能把最近一个测试标签当正式版。没有版本号时标为未发布。
2. 用 `git log --oneline --no-merges BASE..HEAD` 收集候选，把 BASE 和 HEAD 换成确认的引用。再看 `git diff --stat BASE HEAD` 和关键文件的最终差异，补上合并时才发生的行为变化。
3. 建一张内部对照表，每行记提交、用户原来遇到的事、现在的行为、适用平台和证据。相同功能合并。剔除已撤销的功能、纯重构、测试和流水线调整。未开放的开关不能写成人人可用。
4. 有不兼容变化时先写受影响的人、升级前动作和验证方法。其余按新增、改进、修复分组，省略空组。每条只写一个场景和结果，用实际界面里的名称。已知限制单列。没有可见改动就明说。
5. 逐条回查最终代码、测试或已确认的发布记录。删掉未测的性能数字、内部编号和私人信息。把范围与待确认点作为给维护者的附注，与可直接发布的正文分开。

例如两次提交分别调整搜索状态和补回归测试，最终行为是清空关键词后能看到全部记录。正文只写一次“清空搜索框后，列表会重新显示全部记录。”
