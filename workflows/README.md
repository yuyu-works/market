<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/lockup-horizontal-dark.svg">
    <img src="./assets/lockup-horizontal.svg" alt="Kettu" width="280">
  </picture>
  <br>
  Workflows 官方工作流库
</h1>

<p>
  <a href="#官方工作流"><img src="https://img.shields.io/badge/%E5%AE%98%E6%96%B9%E5%B7%A5%E4%BD%9C%E6%B5%81-16%20%E5%A5%97-fa5615?style=flat-square&labelColor=3f3f46" alt="16 套官方工作流"></a>
  <a href="#编写新工作流"><img src="https://img.shields.io/badge/%E6%A0%BC%E5%BC%8F-YAML%20%E6%B5%81%E7%A8%8B%E5%9B%BE-0f766e?style=flat-square&labelColor=3f3f46" alt="YAML 流程图"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/KettuAI/workflows?label=%E8%AE%B8%E5%8F%AF%E8%AF%81&style=flat-square&labelColor=3f3f46&color=71717a" alt="MIT 许可证"></a>
</p>

<h3>带人工审阅关口的可视化多 Agent 流水线。</h3>

<p>
  发布于 <b>Kettu Marketplace</b>（<code>@kettu-labs</code>）的官方多 Agent 工作流模板 ——<br>
  将调研、设计、开发、异构 Agent 交叉代码审查与发布串联成可靠流程。
</p>

<p>
  <a href="#官方工作流"><b>浏览工作流</b></a> ·
  <a href="#编写新工作流">编写工作流</a> ·
  <a href="https://github.com/KettuAI/Kettu">桌面端</a> ·
  <a href="https://www.kettu.sh/zh-CN/">官网</a> ·
  <a href="https://www.kettu.sh/zh-CN/docs/">文档</a> ·
  <a href="https://kettu.sh/discord">Discord</a> ·
  <a href="https://t.me/KettuAI">Telegram 群</a> ·
  <a href="https://www.kettu.sh/zh-CN/community/">交流群</a> ·
  <a href="./README.en.md">English</a>
</p>

</div>

本仓库存放 [Kettu](https://github.com/KettuAI/Kettu) 的官方多阶段工作流模板。工作流由一系列串行或并行的流程图步骤组成，每一步都在独立会话中执行，并在关键节点自动停下等你审阅拍板。启动任务时你可以自由指定每一步由哪款 Agent 负责，无需绑定特定模型或厂商。

这些工作流以 `@kettu-labs` 身份发布在 Kettu Marketplace 中：在 Kettu 内打开 **Marketplace › Workflows** 即可从社区列表添加，也可直接在 **Added from GitHub** 中粘贴任意 `workflow.yaml` 链接导入。所有工作流首次运行及每次更新前都需要你的显式确认。

<a id="官方工作流"></a>

## 官方工作流

| 工作流                                                             | 用途说明                                                                                       |
| :----------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| [Compare two approaches](compare-approaches/workflow.yaml)         | 先明确问题与评估标准，在两条独立分支上并行搭建原型，再用实测证据对比助你决策                   |
| [Dependency upgrade](dependency-upgrade/workflow.yaml)             | 盘点过时依赖与破坏性变更，按你批准的顺序分步升级、跑通构建与测试并发起 PR                      |
| [Feature development](feature-development/workflow.yaml)           | 从可行性调研、设计评审、编码实现、另一款 Agent 交叉代码审查到最终发布的完整需求流              |
| [Fix a bug](fix-a-bug/workflow.yaml)                               | 先复现缺陷，再补测试修复，交由另一款 Agent 复审后合并交付                                      |
| [Frontend + backend](frontend-backend/workflow.yaml)               | 拆分前后端与接口契约，在各自独立分支并行开发，联调测试并审查后交付                             |
| [Incident investigation](incident-investigation/workflow.yaml)     | 收集现场证据、定位并验证根因，经你确认后带回归测试修复并撰写无指责复盘报告                     |
| [Performance optimization](performance-optimization/workflow.yaml) | 先建立可复现基线并做性能剖析，定位真正瓶颈后优化，仅在同口径实测有收益时保留改动               |
| [Pull request review](pull-request-review/workflow.yaml)           | 双 Agent 并行从缺陷与安全两个维度审查 PR，逐条核实发现并经你批准后发布评审意见                 |
| [Research report](research-report/workflow.yaml)                   | 先对齐调研问题，再从两个视角并行查证、合写带来源报告并逐项事实核查                             |
| [Safe refactor](safe-refactor/workflow.yaml)                       | 先用测试钉住现有行为，重构保持外部行为不变，再由另一款 Agent 核验未削弱测试且行为一致          |
| [Security audit](security-audit/workflow.yaml)                     | 测绘攻击面、排查潜在漏洞并逐条复现验证，由你决定是否立即修复                                   |
| [Technical design](technical-design/workflow.yaml)                 | 深入调研问题并输出技术设计文档供你审阅，不直接改动业务代码                                     |
| [Increase test coverage](test-coverage/workflow.yaml)              | 找出最关键的未覆盖路径，编写能抓出真实回归的测试，并由另一款 Agent 核验测试有效性              |
| [Test-first feature](test-first-feature/workflow.yaml)             | 先将行为写成规范供你评审，转化为失败测试，再在不改动测试的前提下实现至全绿                     |
| [Design and build a UI change](ui-design-and-build/workflow.yaml)  | 先出三套界面方向供你选定，实现后在浅色/深色与不同尺寸下逐项核验再提交审阅                      |
| [Write documentation](write-documentation/workflow.yaml)           | 依据源码拟定文档大纲供你确认，撰写后逐条核对命令、示例与代码事实确保零误差                     |

<a id="编写新工作流"></a>

## 编写新工作流

1. 在你自己的仓库里创建小写短横线命名的文件夹（如 `my-workflow/`），内含 `workflow.yaml` 与简短的纯文本 `README.md`（商店详情页按纯文本展示，目录内的 README 请不要使用 Markdown 语法）。
2. 按 Kettu 工作流格式编写 `workflow.yaml`：包含 `format: 1`、英文 `name` 与 `description`、`locales` 多语言翻译，以及按顺序排列的 `steps`（每步定义 `id`、`name`、`prompt`、`by: agent` 或 `by: you`、交付物类型 `document`/`outcome`/`note`，以及流向后续步骤或 `end: done` / `end: dropped` 的 `outcomes`）。请勿硬编码具体的 Agent、Harness 或模型名。
3. 在 Kettu 应用内让 Agent 对目录运行 `marketplace_check`，或在**市场 › 发布**里选这个文件夹，提交前会先检查所有字段。
4. 从你自己的 GitHub 仓库发布：在 Kettu 里打开**市场 › 发布**，选 **GitHub 仓库**，填上地址。本仓库不接收新工作流，也不接收外部 Pull Request，详见[参与说明](./CONTRIBUTING.zh-CN.md)。

## 开源生态

| 仓库                                                            | 说明                                                                 |
| :-------------------------------------------------------------- | :------------------------------------------------------------------- |
| [**KettuAI/Kettu**](https://github.com/KettuAI/Kettu)           | 桌面工作台（macOS、Windows、Linux）、服务端无头 Daemon 与 Web 客户端 |
| [**KettuAI/ios**](https://github.com/KettuAI/ios)               | 原生 SwiftUI iPhone & iPad 应用（iOS 18+）                           |
| [**KettuAI/android**](https://github.com/KettuAI/android)       | 原生 Kotlin & Jetpack Compose Android 应用（Android 8.0+）           |
| [**KettuAI/relay**](https://github.com/KettuAI/relay)           | 轻量级 Go 自建中继服务（`kettu-relay`），用于端到端加密远程连接      |
| [**KettuAI/plugins**](https://github.com/KettuAI/plugins)       | 发布于 Kettu Marketplace（`@kettu-labs`）的官方沙箱插件源码          |
| [**KettuAI/workflows**](https://github.com/KettuAI/workflows)   | 发布于 Kettu Marketplace 的官方多 Agent 工作流模板 —— _本仓库_       |
| [**KettuAI/themes**](https://github.com/KettuAI/themes)         | 官方与社区配色主题库                                                 |

## 社区与参与贡献

- **问题与建议**：欢迎用任意语言提交 [Issue](https://github.com/KettuAI/workflows/issues/new)。本仓库不接收外部 Pull Request，详见[参与说明](./CONTRIBUTING.zh-CN.md)。
- **用户交流群**：加入 [Discord（`kettu.sh/discord`）](https://kettu.sh/discord)、[Telegram 群（`@KettuAI`）](https://t.me/KettuAI)，或访问 [kettu.sh/zh-CN/community](https://www.kettu.sh/zh-CN/community/) 获取最新微信交流群二维码。

## 许可证

采用 [MIT](./LICENSE) 开源许可。
