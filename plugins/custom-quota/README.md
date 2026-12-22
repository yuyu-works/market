Connect Yuyu Code's Plan quota view, sidebar plan ring, and Model API composer notices to any self-hosted, local, or custom HTTP quota service using the Kettu external quota v1 JSON protocol.

Use it to bring read-only plan limits and balances from local proxies, team gateways, or external quota managers into Yuyu Code without hardcoding any third-party tool, or fork it as a template for your own quotaSource plugin.

Set it up
Open this plugin's page in Yuyu Code Marketplace, enter your quota endpoint URL (for example http://127.0.0.1:8317 or https://gateway.internal/v1/kettu/quotas), and add an optional read-only token. When you enter a bare origin or /v1 base address, the plugin queries /v1/kettu/quotas automatically.

Protocol overview
- Request: read-only HTTP(S) GET with Accept: application/json and optional Authorization: Bearer <token> or x-api-key: <token>.
- Response: Kettu v1 JSON object containing version 1, optional nextRefreshSeconds (15 to 3600), and a cards array. Each card declares id, title, optional brand, tier, pooled count, limits windows, balances, observedAt, and optional route metadata.
- Global deduplication: when a non-pooled card includes brand and accountEmail (or a precomputed 64-char hex accountIdentityHash), the plugin hashes "kettu:quota-account:v1\0" + canonicalBrand + "\0" + email.toLowerCase() via crypto.sha256 so duplicate accounts merge automatically with native subscriptions and other external sources. While hashing is on, the raw email is removed from every card, including pooled cards and cards without a brand.
- Model API matching: when Auto-link matching Model API is enabled, the plugin compares your endpoint origin against Yuyu Code's configured Model Providers via providers.list and attaches route.providerId automatically.

Where the token goes
- The token is sent only to the origin it was first used with. After you change the address, the plugin sends nothing until you enter a new token or run "Use token for this address".
- Over http, the token is sent only to this computer and private networks: private, link-local and 100.64.0.0/10 addresses, host names without a dot, and names ending in .local, .lan, .internal, .home.arpa or .localhost. The plugin cannot look up DNS, so any other domain counts as public even if it resolves to a private address. Use https there.
- A refused request is reported by its HTTP status only, without the response text.

What it may do
It uses network.custom locked strictly to the origin you enter in its URL setting, and providers.read to inspect sanitized Model Provider summaries (names, endpoints, and enabled models; never API keys or custom headers). External quota sources are strictly read-only and never write to Yuyu Code's Usage statistics database.
