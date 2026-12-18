# 补丁验收 · Patch acceptance

给出补丁文件和它声称解决的问题。Agent 先通读补丁，在隔离的副本里核对，列出名副其实和名不副实的地方。你接受以后，它会再核对一次文件的 SHA-256 和仓库状态，在新分支上应用，不推送也不合并。文件或仓库变了就不会应用。

Give the patch and what it claims to solve. The agent reads all of it first, checks it in a separate copy and lists which claims hold. After you accept, it compares the file's SHA-256 and the state of the repository again, then applies the patch on a new branch without pushing or merging. If either has changed, nothing is applied.

yuyu-works · MIT
