# modules/config

`config_get` and `config_set` over `~/.orch/config.toml` (`$ORCH_HOME/config.toml`).
The schema and every default are `core/schemas/config.schema.ts`; paths use its
snake_case names, one level deep: `<section>.<key>`.

- `useCases/configSet` - validate the whole config with the new value, edit the one line
  (comments stay), re-parse to prove the edit, write atomically, then `ctx.reloadConfig()`
- `services/configFileText` - read, parse, fill defaults, temp-file-and-rename write
- `utils/tomlEdit` - set or remove one `key = value` line inside a `[section]`
- Both run in the daemon, so the daemon's own config is the one that changes
