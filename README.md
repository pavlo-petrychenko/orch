# orch

orch supervises Claude Code orchestrators and the agents they start. An orchestrator
is a Claude Code session that plans the work and hands it to agents: other Claude Code
sessions, each in its own [Herdr](https://herdr.dev) terminal and git worktree. orch
watches all of them through Claude Code hooks. When an agent finishes a turn, waits on a
permission, stalls or loses its terminal, orch wakes its orchestrator. Questions for you
go to one queue, which you answer in the Herdr board or from Telegram.

One binary, `orch`, is the daemon (`orchd`), the CLI, the MCP server and the hook runner.
The daemon keeps its state in `~/.orch`; launchd keeps it running.

## Screenshots

**An orchestrator starts agents for you and raises only what needs your decision.**

![An orchestrator starts agents for you and raises only what needs your decision.](https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/docs/screenshots/board.png)

**One inbox for every orchestrator, sorted by how soon each item needs you.**

![One inbox for every orchestrator, sorted by how soon each item needs you.](https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/docs/screenshots/waiting-on-me.png)

**Answer an agent's question in one click, or in your own words.**

![Answer an agent's question in one click, or in your own words.](https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/docs/screenshots/event-question.png)

**Full context puts the agent's reasoning and the trade-offs of each choice in front of you.**

![Full context puts the agent's reasoning and the trade-offs of each choice in front of you.](https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/docs/screenshots/event-question-full.png)

<details>
<summary>More screenshots</summary>

**Ask the agent before you decide; asking does not answer or close the item.**

![Ask the agent before you decide; asking does not answer or close the item.](https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/docs/screenshots/event-question-ask.png)

**Permission prompts from every agent come to one place, with the exact command.**

![Permission prompts from every agent come to one place, with the exact command.](https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/docs/screenshots/event-permission.png)

**A go/no-go shows the whole PR stack and its state before you say Go.**

![A go/no-go shows the whole PR stack and its state before you say Go.](https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/docs/screenshots/event-go-stack.png)

**An agent hands in finished work with its evidence, and you review it in place.**

![An agent hands in finished work with its evidence, and you review it in place.](https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/docs/screenshots/event-review.png)

**Triage walks you through everything that waits on you, one key per decision.**

![Triage walks you through everything that waits on you, one key per decision.](https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/docs/screenshots/triage.png)

**See what every agent of an orchestrator is doing.**

![See what every agent of an orchestrator is doing.](https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/docs/screenshots/agents-tab.png)

**Activity shows what ended; nothing there waits on you.**

![Activity shows what ended; nothing there waits on you.](https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/docs/screenshots/activity-tab.png)

**Start a new orchestrator for a workspace in one dialog.**

![Start a new orchestrator for a workspace in one dialog.](https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/docs/screenshots/new-orchestrator.png)

**Close an orchestrator and choose whether its agents keep running.**

![Close an orchestrator and choose whether its agents keep running.](https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/docs/screenshots/close-orchestrator.png)

</details>

## Requirements

- macOS (Apple silicon or Intel)
- [Herdr](https://herdr.dev), with its `hc` command
- [Claude Code](https://docs.anthropic.com/en/docs/claude-code)
- Recommended: [agent-plan-review](https://github.com/pavlo-petrychenko/agent-plan-review),
  so orch can follow the plans your agents send for review

## Install

The whole stack (Herdr config, orch, agent-plan-review and the rest), tested together:

```sh
npx herdr-kit
```

orch alone:

```sh
curl -fsSL https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/install.sh | bash
```

The script:

1. Clones this repo to `~/.local/share/orch` at the newest release tag.
2. Downloads the release binary for your CPU, checks it against `SHA256SUMS`, and
   installs it as `~/.orch/bin/orch`. You do not need Bun.
3. Adds orch's hooks to `~/.claude/settings.json` and its MCP server to `~/.claude.json`.
   It keeps every other hook and server, and backs each file up first
   (`<file>.bak-orch-<time>`).
4. Writes and starts the launchd job `dev.orch.orchd`.
5. Installs the orch mod and layout into Herdr, when `~/.config/herdr-app` exists.
6. Asks for your name and an optional Telegram bot, and writes them to the config.

Flags (pass them after `bash -s --`):

| Flag | What it does |
|---|---|
| `--ref <tag>` | Install this version, not the newest |
| `--from-source` | Build the binary with Bun from the checkout, not download it |
| `--name <name>` | What orch's texts call you |
| `--telegram-token <token>` / `--telegram-chat-id <id>` | The Telegram bot |
| `--yes` | Ask nothing |
| `--no-launchd` / `--no-ui` | Skip the launchd job / the Herdr mod |
| `--dry-run` | Print every change, write nothing |
| `--uninstall` | Take orch out again |

Add `~/.orch/bin` to your `PATH` to type `orch` in a shell.

## Update

Run the install command again. It downloads the new binary, puts the hooks, the MCP
server and the Herdr mod in again, and restarts the daemon. Your data and config stay.

## Uninstall

```sh
bash ~/.local/share/orch/install.sh --uninstall
```

This stops the launchd job and takes orch out of Claude Code and Herdr. Each file orch
changed gets its bytes from before the install back, or, if you changed it since, loses
only orch's own entries. Your data stays in `~/.orch`; delete that folder to remove it.

## First steps

```sh
orch ping                       # the daemon is up
orch new work --workspace ~/code/app   # start an orchestrator in a new Herdr space
orch queue                      # what waits on you
orch status                     # orchestrators, their agents and wakes
orch help                       # every command
```

In Herdr, `cmd-shift-o` opens the orch board.

## Config

`~/.orch/config.toml`. Every key has a default. Read and change one key at a time:

```sh
orch config get person
orch config set person.name Anna
orch config set agents.stall_min 15
```

`person.name` is what orch's texts call you ("ask Anna"); the default is "the user".
`[workspaces.<id>]` names the folders `orch new --workspace <id>` offers, and
`[repos."<path>"]` says how agents get a worktree in a repo. Edit those two in the file.
[docs/config.md](docs/config.md) lists every key.

## Telegram

orch can ping you on Telegram when an event waits too long, and take your answers from
there: a reply to its message answers that event, and the buttons pick an option.

1. Make a bot with [@BotFather](https://t.me/BotFather) and copy its token.
2. Send the bot any message, then open
   `https://api.telegram.org/bot<token>/getUpdates` and copy `message.chat.id`.
3. Give both to the installer (it asks), or set them by hand:

   ```sh
   umask 077; printf '%s' '<token>' > ~/.orch/telegram.token
   orch config set telegram.token_file ~/.orch/telegram.token
   orch config set telegram.chat_id <chat id>
   orch notify test
   ```

The token is never written in `config.toml`. Without `telegram.chat_id` orch does not
use Telegram at all. orch reads only the one chat you set.

## Development

```sh
bun install
bun run check          # format, lint, typecheck, tests with coverage
bun run build          # dist/orch
bash install.sh --from-source   # install what you built
```

`CLAUDE.md` has the code rules, `docs/architecture.md` the modules, and
`docs/ui-contract.md` what the Herdr mod reads. A release is a `vX.Y.Z` tag that
matches `package.json`; the release workflow builds the binaries and `SHA256SUMS`.

## License

[MIT](LICENSE)
