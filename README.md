# 鱼鱼 Code 市场内容

[English](./README.en.md) · **简体中文**

[鱼鱼 Code](https://code.anzhiyu.com)（Yuyu Code）市场里的插件、技能、工作流、主题和 Bot 头像包，以及检查和打包它们的脚本。一部分是 yuyu-works 自己写的，大部分跟着 Kettu 的四个公开仓库同步，还有几个来自其他作者。

鱼鱼 Code 通过只读接口读取市场。接口提供的数据包由 `scripts/pack.mjs` 从这个仓库生成。

## 仓库里有什么

| 文件夹 | 内容 | 来源 |
| --- | --- | --- |
| `plugins/` | 42 个沙箱插件，其中 23 个在等客户端更新、还没上架（`scripts/pack.mjs` 的 `HELD`）。每个一个文件夹（`plugin.json`、`sh.kettu/main.js`、`assets/icon.png`、`README.md`）。另有两个原生插件：`dynamic-island/`（Swift，macOS）和 `remote-desktop/`（Rust，macOS 和 Windows）。测试在 `test/` 和 `test-support/`，插件 API 的类型在 `types/` | KettuAI/plugins；`session-board/`、`pelican-test/`、`image-studio/` 和 `delivery-team/` 是 yuyu-works 写的 |
| `skills/` | 8 个技能，每个文件夹里有一份 `SKILL.md` | yuyu-works |
| `workflows/` | 20 个工作流，每个文件夹里有 `workflow.yaml` 和 `README.md` | KettuAI/workflows、yuyu-works |
| `themes/` | 22 个主题：12 个是单个文件（`themes/<name>.json`），10 个带样式表或图片（`packages/<name>/`）。目录文件 `index.json` 由 `scripts/build-index.mjs` 生成 | KettuAI/themes、yuyu-works；移植的配色在 `themes/NOTICE.md` 里注明出处 |
| `avatar-packs/` | 14 套 Bot 头像包，每套一个文件夹（`packs/<name>/`，里面是 `avatars.json`、`README.md` 和 `assets/` 里的图），另有格式规范 `SPEC.md` | KettuAI/avatar-packs；其中 8 套用了别人的画，在各自的 `LICENSE` 里署名 |
| `community/` | 其他作者的条目：5 个插件（其中 3 个在等客户端更新）和 21 个主题，各带 `LICENSE` 和 `SOURCE.md` | 各自的 `SOURCE.md` 里写明的作者 |
| `locales/` | 技能和主题的中文标题和说明，插件和头像包的中文长介绍 | yuyu-works |
| `scripts/`、`docs/` | 打包、检查和[数据包格式](docs/data-package.md) | yuyu-works |
| `native-public/` | [yuyu-works/native-plugins](https://github.com/yuyu-works/native-plugins) 的 README、声明、许可证和 CI | yuyu-works |

`plugins/`、`workflows/`、`themes/` 和 `avatar-packs/` 里的 README 和 `.github/` 是上游的，改得越少，合并越省事。它们介绍的是 Kettu，不是鱼鱼 Code；这些 `.github/` 不在仓库根目录，GitHub 不会运行里面的工作流。README 只有文件名和上游不同：这里 `README.md` 是中文，`README.en.md` 是英文；上游的英文在 `README.md`，中文在 `README.zh-CN.md`。中英文要一起改。

## 打包和检查

需要 Node.js 24，以及装好依赖（`pnpm install`）的 [yuyu-works/yuyu-code](https://github.com/yuyu-works/yuyu-code) 检出。脚本先找 `$YUYU_CODE_DIR`，再找 `../yuyu-code`。

```sh
node scripts/pack.mjs           # 检查每个条目，生成 dist/marketplace.tar
node scripts/pack.mjs --lock    # 把改过的条目记进 marketplace.lock.json
node scripts/serve.mjs          # 在 127.0.0.1 上提供数据包，用来试
```

打包时用客户端自己的发布规则检查每个条目，再用客户端自己的 API 客户端把数据包读一遍。提交、客户端检出和选项都相同，生成的文件就逐字节相同。数据包、锁文件和各个接口见 [docs/data-package.md](docs/data-package.md)。逐个版本的审核见[插件索引签名](docs/data-package.md#review-and-sign-a-plugin-index)和[共用的审核向量](docs/plugin-review-v1.md)。

测试：

```sh
(cd plugins && node --test "test/*.test.mjs")
YUYU_CODE_DIR=<客户端检出> node --experimental-transform-types --test scripts/pack.test.mjs scripts/plugin-index.test.mjs scripts/themes.test.mjs
node --test scripts/release-native.test.mjs scripts/carried.test.mjs scripts/plugin-names.test.mjs
```

## 修改条目

- 改动要小，写在它所属的文件里，这样还能合并上游。
- 用户看得到的产品名写鱼鱼 Code（英文 Yuyu Code）。客户端要解析的标识保持原样：`sh.kettu`、插件脚本里的全局对象 `kettu`、`kettuTheme` 和 `KETTU_*` 变量。
- 改了条目就提高它的版本号（见[版本](#版本)），运行 `node scripts/pack.mjs --lock`，把锁文件和改动一起提交。
- 条目、测试和提交里不要出现密钥、令牌、私有地址或任何人的个人信息。
- 提交说明用英文，遵循 [Conventional Commits](https://www.conventionalcommits.org)，标题最多 50 个字符，正文写明为什么改。

### 我们自己的条目

- 技能是 `skills/<name>/SKILL.md`。`name` 用小写字母和连字符，和文件夹同名；`description` 用英文。
- 工作流的英文和 `locales.zh-CN` 都写在 `workflow.yaml` 里，并自带 `LICENSE`。
- 技能和主题的中文标题和说明写在 `locales/zh-CN.json`，路径和锁文件里的一致。每种语言的说明最多 120 个字符。
- 插件的中文标题和一句话简介写在自己的 `plugin.json` 里。英文说明超过 120 个字符的插件，还要在 `locales/zh-CN.json` 里写一段中文长介绍 `about`，最多 4000 个字符；缺了，打包会停下并指出是哪个插件。补这段中文不用升插件版本。
- 头像包的中文名和一句话简介写在自己的 `avatars.json` 里。它的页面显示 `README.md`，中文显示 `locales/zh-CN.json` 里的 `about`，每套都要写。许可证是 CC BY 的，两种语言都要写明作者、出处和许可证，缺一样打包就会停下。
- 主题用格式 2，带浅色、深色两套配色和选项。改完运行 `node themes/scripts/build-index.mjs`。需要 `theme.css` 或图片的主题放进 `themes/packages/<name>/`，不写进 `index.json`。

### 社区条目

- 只收许可证允许我们收录的条目。没有许可证、来源不清，或者用了别人的角色、音乐、商标的，不管写着什么许可证都不收。
- 条目放在 `community/{plugins,skills,workflows,themes}/<name>/`。`LICENSE` 是许可证全文。`SOURCE.md` 开头写 `handle`、`author`、`license`（SPDX 名称）、`source`、`version` 和 `commit`，作者没有公开仓库的用 `snapshot` 代替 `commit`；`source` 是代码仓库的再加一行 `listing`，写它在 Kettu 市场的编号。接着写改了什么。插件还要写明读代码时看到了什么：它连接哪里、申请哪些权限、是否读取凭据、是否运行自己下载的代码。
- 市场里以原作者为发布者，标为 `official: false`，说明末尾写上作者、许可证和来源。主题包里放不了许可证文件，许可证写在 `theme.json` 的 `notice` 里。
- 只改在客户端里已经不适用的名称。条目名和作者保持原样。

如果你是这里某个条目的作者，想更正或下架，提一个 issue，我们会处理。

#### 跟着作者更新

```sh
node scripts/carried.mjs                                  # 列出落后的；给脚本用加 --json
node scripts/carried.mjs update community/themes/neon     # 把一个主题更新到最新版
```

列表向 Kettu 市场的公开接口查每个条目的最新版本、许可证和要求的 Kettu 版本，不用登录。加上 `--kettu <版本>`，或者 `$YUYU_CODE_DIR` 指向一份客户端检出，还会标出哪些要更新的客户端。

更新时，脚本下载我们现在的版本和新版，每个文件核对 SHA-256，旧版还要和 `snapshot` 对上；再把作者的改动和我们的合到一起，改写 `source`、`version` 和 `snapshot`。`--to <版本>` 指定别的版本，`--dry-run` 只试不写。遇到下面的情况，它什么都不写就停下：

- 许可证、发布者或作者变了，或者条目、版本不在了。弄清楚之前，条目留在原来的版本。
- 文件和它的 SHA-256 对不上，或者路径不安全。
- 我们和作者改了同一行或同一个字段。
- 我们去掉的图片又回来了（原名或换了名字），或者主题又用到了它。去掉过图片的主题，新加的图片也要先有人看过。
- 主题要更新的客户端，或者带了脚本不认识的东西。

看过文件以后，用 `--allow <路径>` 收下，或用 `--leave-out <路径>` 不带它；文件夹以 `/` 结尾。不带的文件，`theme.json` 里写着它的字段也会去掉。

然后重读 `SOURCE.md` 的「Changes」和「Review」，不对的改掉，运行 `node scripts/pack.mjs --lock`，再到客户端里看一眼浅色和深色。

插件会在用户的电脑上运行，脚本只列出来：先读新版的代码，再手动搬。来源是代码仓库的条目也只列出来。

## 版本

- 改过的条目，版本号是上游版本的修订号加一（1.1.1 变成 1.1.2）。没改过的工作流、主题和头像包沿用上游的版本号。
- `upstream-versions.json` 记着每个改过的条目基于上游的哪个版本。上游发了新版，就合并进来，把新版本的修订号加一，再更新这个文件。
- 原生插件在代码里也写了版本：灵动岛在 `native-plugin.json` 和 `Sources/Protocol.swift` 的 `helperVersion`，远程桌面在 `native-plugin.json`、`Cargo.toml` 和 `Cargo.lock`。测试会核对它们是否一致。
- 远程桌面同一个版本重新编译发布时，在后面加构建号，例如 `1.1.2+2`。客户端按文字比较带构建号的版本，`1.1.2+10` 和 `1.1.10` 都会排在 `1.1.2+2` 前面，所以构建号和修订号都不要超过 9。
- 删掉条目、把它加进 `scripts/pack.mjs` 的 `HELD`，或者把它放回来以后，运行 `--lock` 并提交锁文件。离开的条目留在 `retired` 下面，放回来时还用原来的 id。不要删这段历史，也不要把旧路径给新条目用。

## 和上游同步

| 文件夹 | 上游 | 分支 | 最后合并的提交 |
| --- | --- | --- | --- |
| `plugins/` | https://github.com/KettuAI/plugins | `main` | `c6a1dd1`，2026-12-24 |
| `workflows/` | https://github.com/KettuAI/workflows | `main` | `3f10924`，2026-12-22 |
| `themes/` | https://github.com/KettuAI/themes | `main` | `d2eef47`，2026-12-22 |
| `avatar-packs/` | https://github.com/KettuAI/avatar-packs | `main` | `f2065fe`，2026-12-22 |

上游的历史是这个仓库历史的一部分，所以 Git 能找到上次合并到哪里。第一个公开提交以前我们的改动，都在那一个提交里。新克隆的仓库先加上这几个远端，只用来拉取：

```sh
for r in plugins workflows themes avatar-packs; do
  git remote add upstream-$r https://github.com/KettuAI/$r.git
  git config remote.upstream-$r.pushurl DISABLED-read-only
  git config remote.upstream-$r.tagopt --no-tags
done
```

然后，以插件为例：

```sh
git fetch upstream-plugins
git log --oneline "$(git merge-base HEAD upstream-plugins/main)"..upstream-plugins/main
git switch -c sync/<日期>-plugins
git merge --no-commit -X subtree=plugins upstream-plugins/main
scripts/merge-readmes.sh plugins
```

`merge-readmes.sh` 把上游的 `README.md` 合进我们的 `README.en.md`，把它的 `README.zh-CN.md` 合进我们的 `README.md`。再解决剩下的冲突，运行 `git commit`。

上游的新插件用了已发布客户端还没有的接口，就原样留在 `plugins/`，写进 `scripts/pack.mjs` 的 `HELD`，注明它在等什么。每次打包都会列出这些插件，客户端已经能装的，后面会加一句 `This client takes it.`。这时再从 `HELD` 里去掉它，按[修改条目](#修改条目)改好、升版本。

同步必须以合并提交进 `main`。压缩或变基会丢掉 Git 下次合并的起点。同步时一起更新上面的表格，中英文两份都要改。

GitHub Bot 目前是我们自己的版本：它可以用你自己的 GitHub App 登录，需要的几项设置上游后来去掉了。同步碰到它时，保留我们的。

## 原生插件

灵动岛和远程桌面不在数据包里。鱼鱼 Code 从签过名的频道下载它们的二进制，再用自带的公钥核对。每次发布时，`scripts/export-native.mjs` 也把源码导出到 [yuyu-works/native-plugins](https://github.com/yuyu-works/native-plugins)。

灵动岛需要 macOS、Node.js 22 和 Xcode 命令行工具。远程桌面还需要 Rust stable，在 Windows 上需要 MSVC 生成工具，编 macOS 的通用二进制要装两个目标（`rustup target add aarch64-apple-darwin x86_64-apple-darwin`）。

```sh
cd plugins
node --test test/dynamic-island.test.mjs
node dynamic-island/test.mjs
node dynamic-island/build.mjs release --universal --name yuyu-island-darwin-universal

(cd remote-desktop && cargo test --workspace)
node remote-desktop/build.mjs release
KETTU_RD_BIN=release/yuyu-remote-desktop \
  node --test test/remote-desktop.test.mjs test/remote-desktop-notices.test.mjs
```

工作流 `native-plugins.yml` 在 GitHub 的机器上做同样的事。它只能手动启动，一次编一个目标（`dynamic-island-mac`、`remote-desktop-mac` 或 `remote-desktop-win-x64`），不用任何密钥，也不发布。没签名的二进制和它的 `SHA256SUMS` 作为这次运行的产物保留一天，只供测试。

`node scripts/release-native.mjs --dry-run --out <新文件夹>` 在 Mac 上用 ad hoc 签名和一次性密钥把发布步骤走一遍。正式发布由维护者来做。

改了 `Cargo.lock` 以后，用 `node plugins/remote-desktop/scripts/third-party-notices.mjs` 重新生成第三方声明，否则有一项测试会失败。

## 许可证

整个仓库没有统一的许可证。[LICENSE.md](LICENSE.md) 写明哪个文件夹用哪一种：大部分是 MIT，两个原生插件是 AGPL-3.0-only，四套头像包是 CC0-1.0 或 CC-BY-4.0，社区条目各用各的。鱼鱼 Code 的名称、标识和吉祥物不在许可范围内。

## 反馈

条目里的错误和新条目的想法，欢迎提 issue。安全问题请私下报告，在 Security 标签页点「Report a vulnerability」。
