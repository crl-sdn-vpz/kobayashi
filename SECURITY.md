# Security

Report a vulnerability privately with GitHub's **Report a vulnerability** button on this
repository's Security tab. Please don't open a public issue for it.

Kobayashi runs on your machine only: a local MCP server, and a page served on `127.0.0.1` that
needs a per-run token. It makes no network calls of its own, except installing a challenge kit
from npm or PyPI when you click Install on the plan page. Reports about anything that breaks
those limits are especially welcome.

Only the latest release is supported.
