set shell := ["bash", "-euo", "pipefail", "-c"]

# List recipes
default:
    @just --list --unsorted

# First-time setup
setup:
    pnpm install

# Everything that must pass before saying "done"
check: fmt-check lint typecheck test build

# Run Kobayashi as an app: Claude Code headless, the simulator in your browser
run: build
    node bin/kobayashi.mjs

# Build the simulator page (ui/dist) and bundle the MCP server (server/dist/kobayashi.mjs)
build:
    pnpm --filter @kobayashi/ui build
    pnpm --filter @kobayashi/server build

# Start Claude Code with this repo loaded as the Kobayashi plugin
play *args: build
    claude --plugin-dir . {{ args }}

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
