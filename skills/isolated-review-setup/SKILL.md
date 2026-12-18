---
name: isolated-review-setup
description: Prepare a throwaway copy of a repository so another agent can review or try a change without touching the user's checkout, then hand back findings or a patch. Use before an independent review, a risky experiment or a trial fix.
license: MIT
metadata:
  author: yuyu-works
---

# 隔离环境里审查或试修

让另一个 Agent 审查、复现或试修时，不碰用户正在用的工作区。先分开，再动手；结果以报告或补丁的形式拿回来，由用户决定要不要应用。

隔离的是文件和分支，不是安全沙箱：代码仍以当前用户的权限运行。来历不明的代码要放进容器或虚拟机，没有这种环境就只读不跑。

## 1. 记下起点

在原工作区运行 `git status --short --branch`、`git rev-parse HEAD`，写下仓库路径、提交、未提交的文件。待审查的内容有三种，先说清是哪种：某个提交范围、某个分支，还是未提交的改动。

## 2. 建隔离副本

目录名带上用途，放在仓库外面。

```sh
src=/path/to/repo
work="$(mktemp -d "${TMPDIR:-/tmp}/review.XXXXXX")"
git clone --no-hardlinks --no-local "$src" "$work/repo"
git -C "$work/repo" remote remove origin
git -C "$work/repo" switch --detach <提交>
```

- 用独立克隆而不是 `git worktree`：工作树和原仓库共用分支、暂存栈和配置，一不小心就会改到原仓库。
- 去掉远端，免得误推送。
- 要审查未提交的改动时，在原工作区用 `git diff --binary HEAD > "$work/local.patch"` 取出来，在副本里 `git apply`。未跟踪的文件不在补丁里，逐个列出来问用户要不要带。
- 不复制 `.env`、密钥、登录状态和生产数据。测试缺配置就用假的值，或者记成没测。
- 装依赖会运行安装脚本。先看锁文件和 `scripts`，不信任的仓库加 `--ignore-scripts` 或者不装。

## 3. 定好边界再交出去

给执行的 Agent 写清四件事：只能在 `$work/repo` 里读写；基线提交；这次是只读审查，还是可以试修，试修哪几条；要交回什么。不允许推送、发布、连生产环境、读副本以外的文件。

## 4. 交回结果

- 只读审查：每个问题有编号、文件和行号、触发条件、实际结果、应有结果。结束时 `git -C "$work/repo" status --short` 应当是空的，不空就说明改了东西，要写出来。
- 试修：一个问题一个提交，用 `git format-patch <基线>` 导出到 `$work/patches/`，记下每个补丁的 SHA-256、跑过的命令和结果。

## 5. 应用和收尾

应用前再核对一次：原工作区的 `HEAD` 还是当初记的提交，补丁的 SHA-256 没变，`git apply --check` 通过。任何一条不符就停下来重新对，不要强行合并。用户同意以后才应用，而且只应用选中的那几个。

用完先列出要删的目录，确认路径以 `review.` 开头、里面没有用户还要的文件，再删。
