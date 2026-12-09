# quality

Tests that assert on the repo's own shape rather than on one file's behavior. They turn
the rules in the root `CLAUDE.md` into gates. No production code; excluded from coverage.

- `purity` - only `gateways/` and `cli/` import `node:`/`bun:` or touch `Bun`, `process`, `fetch`
- `moduleBoundaries` - other modules only through `index.ts`; only tests reach into `testing/`; no cycles
- `layering` - cli to modules to core; ports only; pure kinds import no gateway or base class
- `fileKinds` - typedefs and constants hold no behavior; every file has a role suffix
- `folderPerKind` - module root holds only `index.ts` and `CLAUDE.md`; a suffix lives in its folder; at most 10 files per kind folder
- `pureUnits` - pure kinds are not classes; zod only in schemas
- `testPresence`, `docs`, `naming`, `commentBudget` - a test beside each file; a `CLAUDE.md` per area; unique prefixes; at most 8% comments
- `registries` - every operation and hook is decorated, wired, exported and tested
- `migrations` - append-only, hashes pinned in `src/migrations/checksums.json`
Each test asserts its input set is non-empty first.
