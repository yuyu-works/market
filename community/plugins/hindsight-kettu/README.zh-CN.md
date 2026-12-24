<div align="center">

<img src="./assets/icon.png" alt="hindsight-kettu icon" width="112" height="112" />

# hindsight-kettu

**为 [Kettu](https://www.kettu.sh) 打造的 [Hindsight](https://github.com/hindsightai/hindsight) 可插拔语义与图谱长期记忆后端、跨记忆反思工具与记忆星云工作台。**

[![License: MIT](https://img.shields.io/badge/License-MIT-6366f1.svg)](./LICENSE)
[![Kettu Plugin](https://img.shields.io/badge/Kettu-Plugin%20API%20v1-8b5cf6.svg)](https://www.kettu.sh/docs/plugins/)
[![Hindsight](https://img.shields.io/badge/Backend-Hindsight%20Cloud%20%26%20自建服务-ec4899.svg)](https://github.com/hindsightai/hindsight)
[![Runtime: mise](https://img.shields.io/badge/Toolchain-mise%20%7C%20Node%2024-0ea5e9.svg)](./mise.toml)

[English](./README.md) | 简体中文

</div>

---

## 核心特性

- **完整 Kettu 记忆后端（`memoryBackend`）**：实现 Kettu 全部 7 个 `memory.*` 钩子（`getStatus`、`getSessionContext`、`list`、`get`、`create`、`update`、`delete`），覆盖**全局 / 项目 / Bot** 三层记忆。
- **同时支持云端与自建服务**：开箱支持 [Hindsight Cloud](https://api.hindsight.ai) 与自建 Hindsight 实例（支持反代子路径如 `/serve`，并自动兼容去除误填的 `/mcp` 后缀）。
- **跨 Agent 双向互通**：全局层采用 Hindsight 原生无 tag 约定，项目层同时维护 `project:<projectKey>` 与 `project:<projectName>`，Bot 层支持按 `botName` 互通及自定义 `botTagMap` 映射，轻松与 Claude Code、Codex、Hermes、Grok 等客户端共享同一份 Hindsight 记忆库。
- **Agent 跨记忆反思工具（`hindsight_kettu__reflect`）**：让 Kettu 中的 Agent 直接调用 Hindsight `/reflect` 端点，基于事实、经历、洞察与心智模型生成有据可查的综合分析。
- **Hindsight 记忆星云工作台（侧边栏自定义页面）**：
  - **记忆星云 & 实体星图**：基于 HTML5 Canvas 的交互式星图，支持按「事实 / 经历 / 洞察 / 全部」切换、阿基米德螺旋星云聚类、悬停脉冲连线、缩放平移与节点详情抽屉。
  - **心智模型工作室**：查看、新建、编辑、触发刷新与删除 Hindsight Mental Models，支持 Markdown 渲染与过时状态提示。
  - **反思台**：交互式发起跨记忆综合反思，并直接查看 `mental_models` 与 `memories` 依据列表。
  - 同时内置声明式 `overview` 降级页面。
- **QuickJS 沙箱与流式大响应支持**：零外部运行时依赖，使用 `network.open` 流式读取突破 256 KB 响应上限；自动保护归并洞察（`observation`）为只读，删除事实采用软失效（`state: "invalidated"`）。

---

## 架构概览

```mermaid
flowchart LR
    Kettu["Kettu 核心与 Agent"] -->|memory.* 钩子与工具| Sandbox["hindsight-kettu\n(QuickJS Wasm 沙箱)"]
    Atlas["Hindsight 记忆星云 UI\n(星云图 / 心智模型 / 反思台)"] <-->|ui.postMessage| Sandbox
    Sandbox -->|network.fetch / network.open\n钥匙串密钥鉴权| Hindsight["Hindsight 服务端\n(Cloud 或自建 REST API)"]
    Hindsight --> Graph["记忆与实体知识图谱"]
    Hindsight --> MM["心智模型与归并洞察"]
    Hindsight --> Recall["多路召回与跨记忆反思"]
```

---

## 跨 Agent 作用域与标签策略

默认使用 **单 Bank + 作用域标签（`single_bank_tagged`）**，所有 AI 工具共享主 Bank（如 `default`），同时保证三层清晰隔离与跨客户端通用：

| Kettu 记忆层 | 写入时的 `tags` | 读取 / 召回匹配规则 | 跨客户端互通效果 |
| --- | --- | --- | --- |
| **全局 (`global`)** | *（不打 tag / untagged）* | 读取所有无 tag 及历史全局记录（排除 `project:*`、`bot:*` 与已映射 Bot 标签） | 完全符合 Hindsight 原生 `untagged = global` 语义，其他 Agent 带 `tags_match: "any"` 查询时自动继承全局记忆。 |
| **项目 (`project`)** | `project:<projectKey>`、`project:<projectName>` | `tags_match: "any_strict"` 匹配任一标签 | 双向互通：其他 Agent 按 `project:<项目名>` 写入或查询均可直接命中，且不暴露本机绝对路径。 |
| **Bot (`bot`)** | `bot:<botId>`、`bot:<botName>` 及 `botTagMap` 映射标签 | `tags_match: "any_strict"` 匹配任一标签 | 双向互通：同名 Bot 自动打通，异名 Bot 可在设置中配置映射（如 `小助理=hermes\|grok:ops`）。 |

若希望不同项目或 Bot 连知识图谱与心智模型都彻底物理隔离，可在设置中将 **Bank 隔离策略** 切换为 `per_scope_bank`，按 `bankIdTemplate`（默认 `kettu-{layer}-{scope}`）路由到独立 Bank。

---

## 安装与启用

### 方式一：Kettu 插件市场（推荐）

1. 打开 **Kettu → 插件市场**，搜索 **`hindsight-kettu`** 并点击安装。
2. 在插件设置页填写 **Hindsight 服务地址**（以及需要的 **API 密钥**），点击 **测试连接** 确认连通。
3. 前往 **设置 → 记忆**，将全局、项目或 Bot 层切换为 **Hindsight** 即可生效。

### 方式二：通过 GitHub 仓库或本地目录安装

在 Kettu 中直接填写本仓库地址 `https://github.com/LastNever/hindsight-kettu` 安装，或克隆到本地后加载目录。

---

## 配置项说明

| 配置键 | 默认值 | 说明 |
| --- | --- | --- |
| `endpoint` | `https://api.hindsight.ai` | Hindsight Cloud 或自建服务根地址（支持子路径，自动去除尾部 `/mcp`）。 |
| `apiKey` | *（自建无鉴权可留空）* | Bearer Token，通过 Kettu `secret` 机制加密存于系统钥匙串；Cloud 模式必填。 |
| `bankStrategy` | `single_bank_tagged` | `single_bank_tagged`（单 Bank + 标签）或 `per_scope_bank`（按作用域分 Bank）。 |
| `bankId` | `default` | 单 Bank 模式与全局层使用的主 `bank_id`。 |
| `bankIdTemplate` | `kettu-{layer}-{scope}` | 分 Bank 模式下的 Bank ID 派生模板。 |
| `botTagMap` | `""` | 可选，逗号/换行分隔的 Bot 跨客户端标签映射，如 `小助理=hermes\|grok:ops`。 |
| `recallBudget` | `mid` | 多路检索深度：`low` / `mid` / `high`。 |
| `recallTypes` | `all` | 召回类型：`all`、`observation`（仅洞察）或 `world,experience`（仅原始事实）。 |
| `contextLimit` | `20` | 新会话开场注入的最近记忆条数上限（`10` / `20` / `30` / `50`）。 |
| `recallMinScore` | `0.2` | 语义召回最低相关度阈值（`0`–`1`，设为 `0` 关闭过滤）。 |

---

## 权限与隐私安全

- **`network.custom`**：所有网络请求**仅**发往你显式配置的 `endpoint` 源站，无任何遥测或第三方请求。
- **`tools`**：向 Agent 注册 `hindsight_kettu__reflect` 反思工具。
- **密钥保护**：API 密钥由系统钥匙串加密保存，所有日志与报错自动脱敏。
- **零本机路径**：项目作用域只使用 Kettu 提供的可移植 `projectKey`，拒绝本地绝对路径。

---

## 本地开发

本项目使用 [mise](https://mise.jdx.dev) 统一管理运行时与开发任务：

```bash
# 信任配置并准备 Node 24
mise trust
mise install

# 语法检查与单元测试
node --check sh.kettu/main.js
node --check sh.kettu/ui/app.js
mise run test
```

---

## 开源协议

[MIT](./LICENSE) © 2026 LastNever
