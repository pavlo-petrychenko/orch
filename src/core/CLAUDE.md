# core

The kernel: no I/O, no feature code. Every other area imports it; it imports none of them.

- `types/` - shapes: `Result`, `JsonValue`, `AbsPath`, `AppContext`, the operation and hook params
- `constants/` - protocol version, error codes, caller scopes, JSON-RPC codes, file names
- `schemas/` - zod schemas for what crosses a boundary: config, RPC messages, hook envelopes
- `base/` - `UseCase`, `Service`, `Repository`, `Projection` bases; they hold `AppContext`
- `decorators/` - `@Operation` and `@Hook`: one declaration is the CLI command, RPC method and MCP tool
- `utils/` - pure functions: paths, config parsing, ULIDs, registry, `invokeHandler`
- A gateway appears here only as its port (`*.typedefs.ts`), never as an adapter.
- Decorators throw at declaration time when a declaration is inconsistent, so a bad one never boots.
