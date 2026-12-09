import { expect, test } from "bun:test";

import type { Message } from "@/modules/journal/entities/message.entity.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { MessageRepository } from "./message.repository.ts";

const BASE: Message = {
  id: "ms-1",
  orchestratorId: "o1",
  kind: "message",
  route: "direct",
  fromAgentId: "a1",
  fromName: "lane",
  toAgentId: "a2",
  toName: "api",
  text: "hello",
  createdAt: 100,
  deliveredAt: null,
  via: null,
};

test("a message saved is read back as it was, and a delivery updates only the delivery", () => {
  const { ctx } = makeJournalHarness();
  const messages = new MessageRepository(ctx);

  messages.save(BASE);
  messages.save({ ...BASE, text: "changed", deliveredAt: 150, via: "typed" });

  expect(messages.byId("ms-1")).toEqual({ ...BASE, deliveredAt: 150, via: "typed" });
  expect(messages.byId("ms-9")).toBeNull();
});

test("what waits for an agent is its direct messages not yet delivered, oldest first", () => {
  const { ctx } = makeJournalHarness();
  const messages = new MessageRepository(ctx);
  messages.save({ ...BASE, id: "ms-3", createdAt: 300 });
  messages.save({ ...BASE, id: "ms-2", createdAt: 200 });
  messages.save({ ...BASE, id: "ms-4", deliveredAt: 5, via: "stop" });
  messages.save({ ...BASE, id: "ms-5", route: "relay" });
  messages.save({ ...BASE, id: "ms-6", toAgentId: "a9" });
  messages.save({ ...BASE, id: "ms-7", toAgentId: null, route: "orchestrator" });

  expect(messages.pendingFor("a2").map((message) => message.id)).toEqual([
    "ms-2",
    "ms-3",
  ]);
});

test("a row with a value the code does not know is read as the safe one", () => {
  const { ctx, database } = makeJournalHarness();
  const messages = new MessageRepository(ctx);
  messages.save(BASE);
  database.exec("PRAGMA ignore_check_constraints = ON");
  database.run("UPDATE messages SET kind = 'odd', route = 'odd', via = 'odd'", []);

  expect(messages.byId("ms-1")).toMatchObject({
    kind: "message",
    route: "relay",
    via: "stop",
  });
});
