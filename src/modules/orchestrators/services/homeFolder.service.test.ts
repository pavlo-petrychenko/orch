import { expect, test } from "bun:test";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

import { HomeFolderService } from "./homeFolder.service.ts";

test("the home holds CLAUDE.md, todo.md, notes/ and briefs/, and keeps what exists", async () => {
  const fs = makeFsFake();
  const homes = new HomeFolderService(makeAppContext({ fs }));
  const home = joinAbs(TEST_PATHS.home, "orchestrators", "t1");
  await fs.writeFile(joinAbs(home, "CLAUDE.md"), "edited by the user");

  expect(await homes.render("t1", "/ws", [])).toBe(home);

  expect(fs.files.get(joinAbs(home, "CLAUDE.md"))).toBe("edited by the user");
  expect(fs.files.get(joinAbs(home, "todo.md"))).toBe("# t1: to do\n");
  expect(await fs.readDir(home)).toEqual(["CLAUDE.md", "briefs", "notes", "todo.md"]);
});
