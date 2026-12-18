# 受控修复 · Controlled repair

说明要修的问题和仓库。Agent 先在隔离的副本里复现并写出带编号的方案，你批准后才动手，备注里可以只批准其中几项，例如 C1。修好后换一个 Agent 在干净的副本里核对。最后得到一个补丁和应用它的命令，你的工作区从头到尾不会被改动。

Describe the problem and the repository. The agent reproduces it in a separate copy and writes a numbered plan; nothing is changed until you approve it, and the note can approve only some items, such as C1. Another agent then checks the patch in a clean copy. You end up with a patch and the command that applies it. Your own checkout is never edited.

yuyu-works · MIT
