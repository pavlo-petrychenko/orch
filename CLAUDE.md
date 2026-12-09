# orch - working agreement

A personal supervisor for Claude Code orchestrators and agents, written in TypeScript on
Bun. One long-lived daemon (`orchd`) owns the state; `orch` is the single binary that is
the daemon, the CLI, the MCP server and the hook runner. `docs/architecture.md` has the
module list; this file has the rules.

## The invariants (never violate)

1. **The event log is the source of truth.** `events` is append-only (the database
   refuses UPDATE and DELETE). Everything else is derived and can be rebuilt from it.
2. **One daemon per `ORCH_HOME`.** A lock file with a pid, a stale-lock check, and a
   stale socket removed on boot. A second daemon refuses to start.
3. **Hooks fail open.** `orch hook <event>` always exits 0. If the daemon is down it
   spools the event to `$ORCH_HOME/spool/` and logs; it never blocks a Claude session.
4. **One declaration, three surfaces.** An `@Operation` is the CLI command, the RPC
   method and (if its surface includes `mcp`) the MCP tool. Never write a second copy.
5. **Only `gateways/` touches the world.** No `node:`, `bun:`, `Bun.`, `process.` or
   `fetch` anywhere else. Everything else gets I/O through a port on `AppContext`.
6. **Migrations are append-only.** A shipped migration is never edited; add a new one.

## Structure

```
src/
  core/        kernel, no I/O: types, constants, schemas, base classes, decorators, utils
  gateways/    the only I/O: <name>/<name>.typedefs.ts (port) + <name>.adapter.ts
  modules/     one feature each; root holds only index.ts and CLAUDE.md
  cli/         composition root: main.ts, registry.wiring.ts, MCP server, hook runtime, RPC client
  migrations/  numbered SQL, hashes pinned in checksums.json
  testing/     fakes, fixtures, helpers; imported only by tests
  quality/     tests that assert the repo's own shape
```

- Every file in a module sits in a kind folder: `types constants entities reducers
  services useCases repositories operations hooks schemas formatters utils`. There are
  no other folder names. The folder is the file's suffix (`foo.service.ts` lives in
  `services/`). A kind folder holds at most 10 files, tests not counted.
- A test sits beside its file as `foo.service.test.ts`.
- A module is reached only through its `index.ts`. A module's `CLAUDE.md` is at most 20
  lines and its H1 is its own path.
- Classes are for units that get `AppContext` or carry a decorator (services, use cases,
  repositories, operations, hooks). Reducers, utils, formatters and schemas are plain
  functions. Zod is imported as a value only in `*.schema.ts`.
- A new operation: write `foo.operation.ts` with `@Operation` (its `cli.flags` lists every
  flag the command reads; any other flag is refused, and `--help` never runs the use case),
  its use case, its schemas and a test; list the class in `src/cli/registry.wiring.ts` and export it from the
  module's `index.ts`. `src/quality/registries.test.ts` fails until all of that is true.
- A new migration: add `NNNN_name.sql`, its entry in `MIGRATIONS`
  (`modules/daemon/constants/migrations.constants.ts`) and its hash in
  `src/migrations/checksums.json`.

## Traps

- **`process.env.HOME` does not change `os.homedir()` in-process.** Isolate with
  `ORCH_HOME` and fakes; only a spawned subprocess sees a new env. Tests never touch the
  real `$HOME`; `src/cli/main.test.ts` spawns the real entry with a temp `ORCH_HOME`.
- **Unix socket paths are limited to about 104 bytes.** The daemon refuses a longer
  `ORCH_HOME`. Keep temp-dir prefixes short.
- **`import { type X }` is not `import type { X }`.** The first still emits a runtime
  import under `verbatimModuleSyntax`.
- **`oxlint` and `oxfmt` must run through `bun`** (`bun ./node_modules/.bin/oxlint`);
  the npm scripts already do.
- **A barrel can create a runtime cycle.** Declarations (`*.typedefs.ts`,
  `*.constants.ts`) are imported directly across modules; implementation goes through
  `index.ts`.
- **The log file is shared.** The daemon, the CLI and hooks append to one `orch.log`;
  rotation can race between processes and lose a line. Accepted.
- **`bun build --compile` embeds the SQL.** Migrations are imported with
  `with { type: "text" }`, so a new migration must be added to `MIGRATIONS` or it is not
  in the binary.

## Toolchain

```sh
bun install
bun run check        # fmt:check + lint + typecheck + test --coverage
bun run fmt          # oxfmt, write
bun run lint         # oxlint + the vendored anti-slop plugin
bun run typecheck    # tsc --noEmit
bun test             # fast, no coverage
bun run build        # dist/orch, a single compiled binary
```

A `PostToolUse` hook (`tools/dev/checkFile.sh`) formats and lints every `.ts` file on
write and feeds lint findings back. Fix them immediately.

## Definition of done

```sh
rm -rf dist && bun run check
```

Never loosen an assertion or lower a gate to go green. If a rule is wrong, change the
rule on purpose and say why; if a test is wrong, fix the code it tests.

Comments say why, never what, and never point at a plan, a ticket or a conversation.
