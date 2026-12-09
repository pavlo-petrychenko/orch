# modules/install

`orch install` writes orch into Claude Code's config; `--remove` takes it out again.

- Default targets: `~/.claude/settings.json` (the 10 hooks, `permissions.allow` entry
  `mcp__orch`) and `~/.claude.json` (`mcpServers.orch`); `--settings-file` / `--mcp-file`
  override them. Tests and checks use temp files only, never the real ones
- `--launchd` writes `~/Library/LaunchAgents/dev.orch.orchd.plist` (KeepAlive); it never
  loads it. Its `PATH` is the installing shell's, plus the folders of `herdr-app`, `hc`, `claude`
- Each file is backed up under `$ORCH_HOME/install/`, and `install.json` records what
  was added. Remove restores the exact bytes when the file is as orch left it, otherwise
  it takes out only orch's own entries
- The hook list and timeouts come from the registry's `@Hook` declarations

- `orch ui install` copies `herdr/` (embedded as text in `herdrAssets.constants.ts`; a test
  fails when it and the folder differ) into a Herdr home, links `data/orch-img`, adds keys.
  It refuses anything there that is not orch's; `<ORCH_HOME>/ui-install.json` holds hashes,
  so remove deletes only files that still match
