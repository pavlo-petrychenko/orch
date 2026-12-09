import { expect, test } from "bun:test";

import { makeBlobsFake } from "@/testing/fakes/blobs.fake.ts";
import { FAKE_HOME } from "@/testing/fakes/env.fake.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";
import { abs } from "@/testing/fixtures/paths.fixture.ts";

import { AttachImageUseCase } from "./attachImage.useCase.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7]);

function setup() {
  const blobs = makeBlobsFake();
  const { ctx } = makeJournalHarness(undefined, { blobs });
  return {
    blobs,
    attach: (path: string) => new AttachImageUseCase(ctx).execute({ path }),
  };
}

test("a screenshot on disk is copied into the store and named by its hash", async () => {
  const { blobs, attach } = setup();
  blobs.files.set(abs("/tmp/shot.png"), PNG);

  const result = await attach("/tmp/shot.png");

  const id = `${blobs.digest(PNG)}.png`;
  expect(result).toMatchObject({ ok: true, value: { id, bytes: PNG.length } });
  expect(result.ok ? result.value.note : "").toContain(id);
});

test("~ means the home folder", async () => {
  const { blobs, attach } = setup();
  blobs.files.set(abs(`${FAKE_HOME}/shots/a.png`), PNG);

  expect((await attach("~/shots/a.png")).ok).toBe(true);
});

test("a relative path, a missing file and a file that is not an image are refused with the reason", async () => {
  const { blobs, attach } = setup();
  blobs.files.set(abs("/tmp/notes.txt"), new TextEncoder().encode("hello"));

  const relative = await attach("shot.png");
  const missing = await attach("/tmp/none.png");
  const text = await attach("/tmp/notes.txt");

  expect(relative).toEqual({
    ok: false,
    error: {
      code: "invalid_input",
      message: 'give an absolute path to the image, not "shot.png"',
    },
  });
  expect(missing.ok ? "" : missing.error.message).toContain("cannot read /tmp/none.png");
  expect(text.ok ? "" : text.error.message).toContain("not an image orch can show");
});
