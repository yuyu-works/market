Connect your Yuyu Code Bots to GitHub Issues, speaking as your own GitHub App or with a personal token.

How it works
This computer polls api.github.com directly every 30 seconds using ETag conditional requests (304 Not Modified responses do not consume GitHub API rate limits). No cloud service is involved. It hands new Issues to the Bot, adds an eyes reaction on receipt, and posts replies with an invisible loop-prevention marker.

Set it up as a GitHub App (replies show the App's name)
1. On GitHub, create a GitHub App with Issues read and write, turn its webhook off, generate a private key, and install the App on your repositories.
2. In Yuyu Code, open your Bot, go to Settings, then Channels, click Connect Feishu, DingTalk, Slack or GitHub, choose GitHub, and click Connect….
3. Enter your repositories (for example octocat/Hello-World), the App ID, and the whole .pem file.
The Bot then takes new Issues and every reply on them, and gets tools to search, read, label, comment on and close issues as the App. Pull requests are left alone. It can set an issue's type (Bug, Feature or Task) and one impact label (impact:critical, impact:major, impact:normal or impact:minor; a new one replaces the old). It never sets the ready label: that is yours to give.

Or with a personal token (replies show your name)
Fill in the repositories and a Fine-grained PAT with Issues and Pull requests read/write access. The Bot takes new Issues and your @mentions of it.

Safety and loop protection
- What people write in issues and comments, titles included, is wrapped as untrusted data, so the Bot triages it according to ROLE.md without following injected instructions.
- Public replies wrap any @name in backticks so they notify no one, and only go to the repositories you filled in.
- Replies carry an invisible marker, and posts by bots are skipped, so the Bot never triggers itself.
- Internal Yuyu Code status notices (such as waiting for group admission) are never posted publicly to GitHub Issues.

What it may do
It only calls api.github.com. The private key or token stays in this computer's key store and is never logged. The key signs short-lived sign-ins; the tokens GitHub gives in return last an hour, reach only the repositories you filled in, and may only write issues. It cannot read local files, run commands, or approve Yuyu Code permission requests from GitHub.

The GitHub name and logo belong to their owner and are used here only to identify the service.
