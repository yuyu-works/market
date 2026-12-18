Four roles, three commands and one handoff format that take a change from design to acceptance.

One long session that designs, builds and reviews its own work tends to agree with itself. Delivery Team splits the work between sessions you start yourself, and gives them a short written handoff so nothing depends on what an earlier session remembers.

The roles
- Designer settles the approach and numbered checks, and writes no code.
- Builder implements the agreed design and reports a result for every check.
- Reviewer reads the change with fresh eyes, read-only.
- Acceptance uses the result the way a user would and decides check by check.

The commands
- deliver sizes a change and says which stages it needs.
- handoff writes the block you paste into the next session.
- accept checks a finished change against what was agreed.

How to use it
1. Install the plugin, then run the deliver command with the change you want.
2. Pick the role when you start each session. Any agent can take any role; the reviewer should not be the session that built the change.
3. Run handoff at the end of a stage and paste its block into the next session.

What it may do
It has no script, asks for no permission, uses no network and reads no secrets. It only adds text that your agents follow. It does not open sessions, switch accounts or models, push or publish: those stay with you.

交付小队把一处改动拆给几个会话：方案设计、实现、审查、验收，各有一个角色。用 deliver 命令判断要走哪几步，用 handoff 写一段交接粘到下一个会话，用 accept 逐条验收。插件没有脚本，不要任何权限，也不会替你开会话、换账号或发布。
