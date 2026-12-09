import { expect, test } from "bun:test";

import { makeBlobsFake } from "@/testing/fakes/blobs.fake.ts";
import { makeProcFake } from "@/testing/fakes/process.fake.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";
import { abs } from "@/testing/fixtures/paths.fixture.ts";

import { RenderDiagramUseCase } from "./renderDiagram.useCase.ts";

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function setup(png: Uint8Array) {
  const blobs = makeBlobsFake();
  const proc = makeProcFake();
  const { ctx } = makeJournalHarness(undefined, { blobs, proc });
  const key = blobs.digest(new TextEncoder().encode("mermaid\0flowchart LR"));
  blobs.files.set(abs(`${ctx.paths.images}/.render/${key}.png`), png);
  return {
    blobs,
    run: () =>
      new RenderDiagramUseCase(ctx).execute({ kind: "mermaid", source: "flowchart LR" }),
  };
}

test("the agent gets the id, the file and the picture itself to look at", async () => {
  const png = new Uint8Array([...SIGNATURE, 1, 2, 3]);
  const { blobs, run } = setup(png);

  const result = await run();

  const id = `${blobs.digest(png)}.png`;
  expect(result).toEqual({
    ok: true,
    value: {
      id,
      path: expect.stringContaining(`/images/${id}`),
      bytes: png.length,
      note: `Use id "${id}" as the imageId of an image block. Look at the picture: re-render if text is cut or tiny or lines cross.`,
      image: { mimeType: "image/png", data: Buffer.from(png).toString("base64") },
    },
  });
});

test("a picture over 3 MB is stored and named but not handed back", async () => {
  const big = new Uint8Array(3 * 1024 * 1024 + 1);
  big.set(SIGNATURE);
  const { run } = setup(big);

  const result = await run();

  expect(result.ok ? result.value.image : "refused").toBeNull();
  expect(result.ok ? result.value.note : "").toContain("too big to show here");
});

test("a diagram that does not compile is the compiler's error, not a result", async () => {
  const { ctx } = makeJournalHarness();

  const result = await new RenderDiagramUseCase(ctx).execute({
    kind: "dot",
    source: "x",
  });

  expect(result.ok).toBe(false);
});
