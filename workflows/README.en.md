<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/lockup-horizontal-dark.svg">
    <img src="./assets/lockup-horizontal.svg" alt="Kettu" width="280">
  </picture>
  <br>
  Workflows
</h1>

<p>
  <a href="#official-workflows"><img src="https://img.shields.io/badge/workflows-16%20official-fa5615?style=flat-square&labelColor=3f3f46" alt="16 official workflows"></a>
  <a href="#writing-a-workflow"><img src="https://img.shields.io/badge/format-YAML%20flowcharts-0f766e?style=flat-square&labelColor=3f3f46" alt="YAML flowcharts"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/KettuAI/workflows?style=flat-square&labelColor=3f3f46&color=71717a" alt="MIT License"></a>
</p>

<h3>Visual multi-agent pipelines with human review gates.</h3>

<p>
  Official multi-agent workflow templates for the <b>Kettu Marketplace</b> (<code>@kettu-labs</code>) —<br>
  orchestrating research, design, implementation, cross-agent review, and shipping.
</p>

<p>
  <a href="#official-workflows"><b>Browse Workflows</b></a> ·
  <a href="#writing-a-workflow">Write a Workflow</a> ·
  <a href="https://github.com/KettuAI/Kettu">Desktop App</a> ·
  <a href="https://www.kettu.sh">Website</a> ·
  <a href="https://www.kettu.sh/docs/">Docs</a> ·
  <a href="https://kettu.sh/discord">Discord</a> ·
  <a href="https://t.me/KettuAI">Telegram</a> ·
  <a href="https://www.kettu.sh/community/">Community</a> ·
  <a href="./README.md">简体中文</a>
</p>

</div>

Workflows for [Kettu](https://github.com/KettuAI/Kettu)'s tasks. A workflow is a flowchart of steps that agents carry out one after another — or in parallel — each in its own session, pausing automatically for your review where it matters. Kettu enforces the steps and transitions between them; you choose which agent handles each step when a task starts (or pin your defaults).

These templates are published to the Kettu Marketplace under `@kettu-labs`. Open **Marketplace › Workflows** in Kettu to add one from the Community catalog, or paste the GitHub URL of any `workflow.yaml` under **Added from GitHub**. Every workflow waits for your approval before it can run, and again after each update.

<a id="official-workflows"></a>

## Official Workflows

| Workflow                                                           | What it does                                                                                                                                                     |
| :----------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Compare two approaches](compare-approaches/workflow.yaml)         | Define the question and how to judge the answer, build two quick prototypes at once in separate branches, then compare them with evidence for your decision.     |
| [Dependency upgrade](dependency-upgrade/workflow.yaml)             | Survey outdated dependencies and their breaking changes, upgrade them in the order you approve, verify the build and tests, then open a pull request.            |
| [Feature development](feature-development/workflow.yaml)           | Research whether it is worth doing, design and plan it with your review, build it, review the code on another agent, then ship it.                               |
| [Fix a bug](fix-a-bug/workflow.yaml)                               | Reproduce the bug, fix it with a test, review the fix on another agent, then ship it.                                                                            |
| [Frontend + backend](frontend-backend/workflow.yaml)               | Split the work and its interface, build the frontend and the backend at once on their own branches, test them together, review, then ship.                       |
| [Incident investigation](incident-investigation/workflow.yaml)     | Gather the evidence, find and prove the root cause for your review, fix it with a regression test, and write a blameless postmortem.                             |
| [Performance optimization](performance-optimization/workflow.yaml) | Measure a baseline you can repeat, profile to find what is actually slow, fix it, and keep the change only if the same measurement shows a real gain.            |
| [Pull request review](pull-request-review/workflow.yaml)           | Read a pull request, review it for bugs and for security on two agents at once, check every finding before you see it, then post the review once you approve it. |
| [Research report](research-report/workflow.yaml)                   | Agree the questions with you, research them from two angles at once, write one report with sources, and fact-check every claim before you get it.                |
| [Safe refactor](safe-refactor/workflow.yaml)                       | Pin today's behavior with tests first, refactor without changing it, then have another agent confirm nothing changed and no test was weakened.                   |
| [Security audit](security-audit/workflow.yaml)                     | Map the attack surface, hunt for vulnerabilities, verify each one before it is reported, and let you decide whether to fix them now.                             |
| [Technical design](technical-design/workflow.yaml)                 | Research the question, then write a design for your review. No code changes.                                                                                     |
| [Increase test coverage](test-coverage/workflow.yaml)              | Find the untested code that matters most, write tests that fail when it breaks, and have another agent check they test something real.                           |
| [Test-first feature](test-first-feature/workflow.yaml)             | Write the behavior down as a spec for your review, turn it into failing tests, then build until they pass without touching the tests.                            |
| [Design and build a UI change](ui-design-and-build/workflow.yaml)  | Draft three directions for a screen, let you pick one, build it, then check the result in light and dark and at small and large sizes before review.             |
| [Write documentation](write-documentation/workflow.yaml)           | Outline the docs from the code for your review, write them, then check every claim, command and example against the real code before they are done.              |

<a id="writing-a-workflow"></a>

## Writing a Workflow

1. In a repository of your own, create a folder named for the workflow in lowercase kebab-case, containing `workflow.yaml` and a short plain-text `README.md` (the Marketplace listing renders it as plain text, so leave out Markdown syntax inside individual workflow READMEs).
2. Write `workflow.yaml` in Kettu's workflow format: `format: 1`, `name` in English, `description`, `when`, translations under `locales` (step and outcome names included, which are only shown: a step still reports an outcome by its own name), and `steps` in order (starting from the first). Each step defines `id`, `name`, `prompt`, `by: agent` or `by: you`, its deliverable (`document`, `outcome`, or `note`), and `outcomes` routing `to` one or more steps or ending with `end: done` / `end: dropped`. Never hardcode a specific agent, harness, or model.
3. Validate it inside Kettu by asking an agent to run `marketplace_check` on the folder, or by choosing the folder in **Marketplace › Publish**, which checks it before anything is sent.
4. Publish it from your own GitHub repository: in Kettu, open **Marketplace › Publish**, choose **GitHub repo** and enter the address. This repository does not take new workflows or outside pull requests; see [Contributing](./CONTRIBUTING.md).

## Open-Source Ecosystem

| Repository                                                      | Description                                                                                    |
| :-------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| [**KettuAI/Kettu**](https://github.com/KettuAI/Kettu)           | Desktop workbench (macOS, Windows, Linux), headless daemon, and web client                     |
| [**KettuAI/ios**](https://github.com/KettuAI/ios)               | Native SwiftUI app for iPhone and iPad (iOS 18+)                                               |
| [**KettuAI/android**](https://github.com/KettuAI/android)       | Native Kotlin & Jetpack Compose app for Android (Android 8.0+)                                 |
| [**KettuAI/relay**](https://github.com/KettuAI/relay)           | Lightweight Go self-hosted relay server (`kettu-relay`) for end-to-end encrypted remote access |
| [**KettuAI/plugins**](https://github.com/KettuAI/plugins)       | Official sandboxed plugins published to the Kettu Marketplace (`@kettu-labs`)                  |
| [**KettuAI/workflows**](https://github.com/KettuAI/workflows)   | Official multi-agent workflow templates for the Kettu Marketplace — _this repository_          |
| [**KettuAI/themes**](https://github.com/KettuAI/themes)         | Community and official color themes catalog                                                    |

## Community & Contributing

- **Issues**: Report a problem or suggest an idea in an [issue](https://github.com/KettuAI/workflows/issues/new), in any language. This repository does not take outside pull requests; see [Contributing](./CONTRIBUTING.md).
- **Community**: Join [Discord (`kettu.sh/discord`)](https://kettu.sh/discord), the [Telegram group (`@KettuAI`)](https://t.me/KettuAI), or get the latest WeChat group QR code at [kettu.sh/community](https://www.kettu.sh/community/).

## License

[MIT](./LICENSE).
