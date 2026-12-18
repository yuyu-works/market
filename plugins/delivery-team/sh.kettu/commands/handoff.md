---
description: Write the handoff for the next session. 给下一个会话写交接。
arguments:
  - name: next
    help: Who takes over, such as reviewer. 交给谁，比如审查。
    required: false
skills: [delivery-handoff]
---
Write a handoff of the current work with the `delivery-handoff` skill. Next: {{next}}

If the next role is not named, choose it from the state of the work and say which one you chose. Check the revision, the changed files and the results of the checks again now instead of relying on memory. Give the result as one block the user can paste into a new session.
