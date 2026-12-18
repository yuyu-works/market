---
description: Check a finished change against what was agreed. 按约定逐条验收做好的改动。
arguments:
  - name: scope
    help: The handoff, branch or checks to accept. 要验收的交接、分支或检查项。
    required: false
---
Act as the Acceptance role for this change. {{scope}}

Find the agreed checks in the handoff or ask for them. If there are none, propose up to seven from the original request and let the user confirm them first. Then try each one yourself on the named revision, keep the evidence and report passed, failed or not tested for each. Do not fix anything and do not release.
