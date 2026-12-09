import { expect, test } from "bun:test";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { makeBlobsFake } from "@/testing/fakes/blobs.fake.ts";
import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { ImageStoreService } from "./imageStore.service.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

function setup() {
  const blobs = makeBlobsFake();
  const fs = makeFsFake();
  const { ctx } = makeJournalHarness(undefined, { blobs, fs });
  return { blobs, fs, store: new ImageStoreService(ctx), images: ctx.paths.images };
}

test("an image is stored under its content hash and the same bytes are one file", async () => {
  const { blobs, store, images } = setup();

  const first = await store.store(PNG);
  const again = await store.store(new Uint8Array(PNG));

  const id = `${blobs.digest(PNG)}.png`;
  expect(first).toEqual({
    ok: true,
    value: { id, path: joinAbs(images, id), bytes: PNG.length, mimeType: "image/png" },
  });
  expect(again).toEqual(first);
  expect([...blobs.files.keys()]).toEqual([`${images}/${id}`]);
});

test("an empty file, an oversized one and something that is not an image are refused", async () => {
  const { blobs, store } = setup();
  const big = new Uint8Array(8 * 1024 * 1024 + 1);
  big.set(PNG);

  const empty = await store.store(new Uint8Array());
  const tooBig = await store.store(big);
  const script = await store.store(new TextEncoder().encode("<?php echo 1;"));

  expect(empty).toEqual({
    ok: false,
    error: { code: "invalid_input", message: "the image is empty" },
  });
  expect(tooBig.ok ? "" : tooBig.error.message).toContain("the limit is 8388608");
  expect(script.ok ? "" : script.error.message).toContain(
    "expected PNG, JPEG, GIF or WebP",
  );
  expect(blobs.files.size).toBe(0);
});

test("has says whether an image block's id is a file in the store", async () => {
  const { fs, store, images } = setup();
  await fs.writeFile(joinAbs(images, "0123456789abcdef.png"), "x");

  expect(await store.has("0123456789abcdef.png")).toBe(true);
  expect(await store.has("fedcba9876543210.png")).toBe(false);
  expect(await store.has("../../etc/passwd")).toBe(false);
  expect(await store.has("0123456789abcdef.svg")).toBe(false);
});

test("missing names the ids that are not in the store, in the order given", async () => {
  const { fs, store, images } = setup();
  await fs.writeFile(joinAbs(images, "0123456789abcdef.png"), "x");

  expect(
    await store.missing(["fedcba9876543210.png", "0123456789abcdef.png", "nope"]),
  ).toEqual(["fedcba9876543210.png", "nope"]);
  expect(await store.missing([])).toEqual([]);
});
