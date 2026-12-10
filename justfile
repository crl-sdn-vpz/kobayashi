set shell := ["bash", "-euo", "pipefail", "-c"]

# List recipes
default:
    @just --list --unsorted

# First-time setup: Node packages, and the Python kit's pinned packages (uv)
setup:
    pnpm install
    uv sync --project kits/python --locked

# Everything that must pass before saying "done"
check: fmt-check lint typecheck test build

# Run Kobayashi as an app: Claude Code headless, the simulator in your browser
run: build
    node bin/kobayashi.mjs

# Install the `kobayashi` command (a link in ~/.local/bin to bin/kobayashi.mjs)
install: setup build
    mkdir -p ~/.local/bin
    ln -sf "{{justfile_directory()}}/bin/kobayashi.mjs" ~/.local/bin/kobayashi
    @case ":$PATH:" in *":$HOME/.local/bin:"*) echo "Installed: run kobayashi";; *) echo "Installed to ~/.local/bin/kobayashi; add ~/.local/bin to your PATH";; esac

# Remove the `kobayashi` command
uninstall:
    rm -f ~/.local/bin/kobayashi

# Build the simulator page (ui/dist) and bundle the MCP server (server/dist/kobayashi.mjs)
build:
    pnpm --filter @kobayashi/ui build
    pnpm --filter @kobayashi/server build

# Build the plugin as users install it (release/kobayashi) and check it against the plugin directory
plugin: build
    node bin/build-plugin.mjs release/kobayashi
    claude plugin validate --profile directory release/kobayashi

# Commit the built plugin to the `release` branch that the marketplace installs from (no push)
release: plugin
    #!/usr/bin/env bash
    set -euo pipefail
    test -z "$(git status --porcelain)" || { echo "commit your changes first: a release names a commit"; exit 1; }
    tree=release/branch
    if [ ! -d "$tree" ]; then
      if git show-ref --quiet refs/heads/release; then git worktree add "$tree" release
      else git worktree add --orphan -b release "$tree"; fi
    fi
    rsync -a --delete --exclude .git release/kobayashi/ "$tree"/
    version=$(node -p 'require("./.claude-plugin/plugin.json").version')
    git -C "$tree" add -A
    git -C "$tree" diff --cached --quiet && { echo "release branch already matches this build"; exit 0; }
    git -C "$tree" commit -q -m "release: kobayashi $version" -m "Built by \`just release\` from $(git rev-parse --short HEAD) on main."
    echo "committed kobayashi $version to the release branch; push it with: git push origin release"

# Start Claude Code with this repo loaded as the Kobayashi plugin
# Interactive Claude Code with this plugin, always on the claude.ai login (never an API key).
play *args: build
    node bin/claude-login.mjs
    env -u ANTHROPIC_API_KEY -u ANTHROPIC_AUTH_TOKEN claude --plugin-dir . {{ args }}

fmt:
    pnpm run fmt

fmt-check:
    pnpm run fmt:check

lint:
    pnpm run lint

typecheck:
    pnpm -r --if-present run typecheck

test *args:
    pnpm -r --if-present run test {{ args }}

# M0 spike 1: toy MCP server with a tool that blocks (docs/spikes/01-blocking-listen.md)
spike-listen *args:
    node spikes/blocking-listen/src/server.ts {{ args }}

# M0 spike 2: bare speech page on http://localhost:5179 (docs/spikes/02-browser-speech.md)
spike-speech:
    node spikes/browser-speech/serve.ts
