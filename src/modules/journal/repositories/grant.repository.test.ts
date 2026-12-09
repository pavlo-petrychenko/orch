import { expect, test } from "bun:test";

import type { Grant } from "@/modules/journal/entities/grant.entity.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { GrantRepository } from "./grant.repository.ts";

const BASE: Grant = {
  id: "gr-1",
  orchestratorId: "o1",
  agentId: "a1",
  agentName: "lane",
  what: "deploy to stage",
  scope: "api",
  until: null,
  createdAt: 100,
};

function stocked() {
  const { ctx } = makeJournalHarness();
  const grants = new GrantRepository(ctx);
  grants.save(BASE);
  grants.save({
    ...BASE,
    id: "gr-2",
    agentId: "a2",
    agentName: "api",
    scope: null,
    until: 500,
  });
  grants.save({
    ...BASE,
    id: "gr-3",
    orchestratorId: "o2",
    agentId: "a3",
    createdAt: 300,
  });
  return grants;
}

test("grants in force are listed oldest first, for everyone, one orchestrator or one agent", () => {
  const grants = stocked();

  expect(grants.active(200, {}).map((grant) => grant.id)).toEqual([
    "gr-1",
    "gr-2",
    "gr-3",
  ]);
  expect(grants.active(200, { orchestratorId: "o1" }).map((grant) => grant.id)).toEqual([
    "gr-1",
    "gr-2",
  ]);
  expect(grants.active(200, { agentId: "a2" })).toEqual([
    { ...BASE, id: "gr-2", agentId: "a2", agentName: "api", scope: null, until: 500 },
  ]);
});

test("a grant whose time has come is not in force, and one with no end always is", () => {
  const grants = stocked();

  expect(grants.active(499, {}).map((grant) => grant.id)).toContain("gr-2");
  expect(grants.active(500, {}).map((grant) => grant.id)).toEqual(["gr-1", "gr-3"]);
});

test("saving a grant twice leaves the first", () => {
  const grants = stocked();

  grants.save({ ...BASE, what: "something else" });

  expect(grants.active(0, { agentId: "a1" })[0]?.what).toBe("deploy to stage");
});
