import { expect, test } from "bun:test";

import {
  allKindSuffixes,
  CORE_EXTRA_SUFFIXES,
  KIND_SUFFIXES,
  kindOf,
} from "./sourceKinds.utils.ts";

test("kindOf reads the kind folder of a module or kernel file", () => {
  expect(kindOf("modules/daemon/services/lock.service.ts")).toBe("services");
  expect(kindOf("core/utils/result.utils.ts")).toBe("utils");
  expect(kindOf("core/base/appUnit.base.ts")).toBe("base");
});

test("kindOf is null where no kind folder exists", () => {
  expect(kindOf("modules/daemon/index.ts")).toBeNull();
  expect(kindOf("gateways/fs/fs.adapter.ts")).toBeNull();
  expect(kindOf("cli/main.ts")).toBeNull();
});

test("no suffix belongs to two folders, so a file's folder is never ambiguous", () => {
  const suffixes = allKindSuffixes();
  expect(new Set(suffixes).size).toBe(suffixes.length);
  expect(KIND_SUFFIXES.size).toBe(12);
  expect(CORE_EXTRA_SUFFIXES.size).toBe(2);
});
