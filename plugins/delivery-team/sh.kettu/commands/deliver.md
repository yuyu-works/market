---
description: Plan how one change goes from design to acceptance. 规划一处改动从设计到验收怎么走。
arguments:
  - name: change
    help: What should change, in a sentence. 要改什么，一句话。
---
Plan the delivery of this change: {{change}}

Look at the repository first, then size it:

- **Small**: one obvious place, easy to undo. One session builds it and another reviews it.
- **Normal**: several files, or behavior users notice. Design, build, review, acceptance.
- **Careful**: stored data, permissions, payments, public interfaces or anything hard to undo. As normal, and the user approves the design before anyone builds.

Answer with the size and why, the stages it needs with the role of this plugin for each (Designer, Builder, Reviewer, Acceptance), what each stage hands to the next, and where the user decides. The reviewer and the acceptance check must each be a session that did not build the change.

Do not start building and do not open other sessions on your own. End by asking the user whether to go ahead with the first stage here.
