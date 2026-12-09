import { expect, test } from "bun:test";

import { CREATABLE_KINDS } from "@/modules/events/constants/events.constants.ts";

import { requiredText } from "./blockRules.utils.ts";
import { describeEventCreate } from "./eventDescription.utils.ts";

test("the description names every creatable kind with its required blocks", () => {
  const description = describeEventCreate();

  for (const kind of CREATABLE_KINDS) {
    expect(description).toContain(`- ${kind}: ${requiredText(kind)}.`);
  }
  expect(description).toContain("Never use AskUserQuestion");
  expect(description).not.toContain("- permission:");
  expect(description).not.toContain("- plan_review:");
});
