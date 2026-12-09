import { describe, expect, test } from "bun:test";

import type { Config } from "@/core/schemas/config.schema.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";
import type { Proc } from "@/gateways/process/process.typedefs.ts";
import { makeBlobsFake } from "@/testing/fakes/blobs.fake.ts";
import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { makeProcFake } from "@/testing/fakes/process.fake.ts";
import { configFrom, makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";
import { abs } from "@/testing/fixtures/paths.fixture.ts";

import { DiagramRenderService } from "./diagramRender.service.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);

function setup(overrides: { proc?: Proc; config?: Config } = {}) {
  const blobs = makeBlobsFake();
  const fs = makeFsFake();
  const proc = makeProcFake();
  const { ctx } = makeJournalHarness(overrides.config, {
    blobs,
    fs,
    proc: overrides.proc ?? proc,
  });
  const work = (kind: string, source: string, extension: string) =>
    abs(
      `${ctx.paths.images}/.render/${blobs.digest(new TextEncoder().encode(`${kind}\0${source}`))}.${extension}`,
    );
  return {
    blobs,
    fs,
    proc,
    render: new DiagramRenderService(ctx),
    work,
    images: ctx.paths.images,
  };
}

describe("a diagram that compiles", () => {
  test("mermaid is rendered by the configured command and stored by its hash", async () => {
    const { blobs, fs, proc, render, work, images } = setup();
    const source = "flowchart LR\n  a --> b";
    blobs.files.set(work("mermaid", source, "png"), PNG);

    const stored = await render.render("mermaid", source);

    const id = `${blobs.digest(PNG)}.png`;
    expect(stored).toEqual({
      ok: true,
      value: { id, path: joinAbs(images, id), bytes: PNG.length, mimeType: "image/png" },
    });
    expect(proc.calls).toHaveLength(1);
    expect(proc.calls[0]).toMatchObject({
      command: "npx",
      options: { timeoutMs: 60_000 },
    });
    expect(proc.calls[0]?.args).toEqual([
      "--no-install",
      "@mermaid-js/mermaid-cli",
      "-i",
      work("mermaid", source, "mmd"),
      "-o",
      work("mermaid", source, "png"),
      "-b",
      "white",
      "-s",
      "3",
      "-q",
    ]);
    expect(fs.files.size).toBe(0);
  });

  test("dot runs graphviz at 130 dpi, and the render timeout comes from config", async () => {
    const config = configFrom({ images: { dot_path: "/opt/dot", render_timeout_s: 5 } });
    const { blobs, proc, render, work } = setup({ config });
    blobs.files.set(work("dot", "digraph{a->b}", "png"), PNG);

    const stored = await render.render("dot", "digraph{a->b}");

    expect(stored.ok).toBe(true);
    expect(proc.calls[0]).toMatchObject({
      command: "/opt/dot",
      options: { timeoutMs: 5000 },
    });
    expect(proc.calls[0]?.args.slice(0, 2)).toEqual(["-Tpng", "-Gdpi=130"]);
  });
});

describe("a render that fails", () => {
  test("a diagram the compiler refuses comes back with the compiler's error, cut short", async () => {
    const { fs, proc, render } = setup();
    proc.enqueue({
      stdout: "",
      stderr: `Parse error on line 2 ${"x".repeat(2000)}`,
      exitCode: 1,
    });

    const stored = await render.render("mermaid", "flowchart LR\n  a -->");

    expect(stored.ok).toBe(false);
    const message = stored.ok ? "" : stored.error.message;
    expect(stored.ok ? "" : stored.error.code).toBe("invalid_input");
    expect(message).toStartWith(
      "the mermaid compiler refused the diagram (exit 1): Parse error on line 2",
    );
    expect(message.endsWith("...")).toBe(true);
    expect(message.length).toBeLessThan(1700);
    expect(fs.files.size).toBe(0);
  });

  test("a compiler that speaks on stdout is quoted from there", async () => {
    const { proc, render } = setup();
    proc.enqueue({ stdout: "syntax error in line 1", stderr: "", exitCode: 1 });

    const stored = await render.render("dot", "digraph{");

    expect(stored.ok ? "" : stored.error.message).toContain("syntax error in line 1");
  });

  test.each([
    ["mermaid", "images.mermaid_command"],
    ["dot", "images.dot_path"],
  ] as const)("a missing %s binary says which config key to set", async (kind, key) => {
    const { proc, render } = setup();
    proc.enqueue({ stdout: "", stderr: "", exitCode: 127 });

    const stored = await render.render(kind, "x");

    expect(stored).toMatchObject({ ok: false, error: { code: "unavailable" } });
    expect(stored.ok ? "" : stored.error.message).toContain(`set ${key} in config.toml`);
  });

  test("a compiler that hangs past the timeout is reported, not waited for", async () => {
    const proc: Proc = {
      ...makeProcFake(),
      run: () => Promise.reject(new Error("timed out after 60000 ms")),
    };
    const { render } = setup({ proc });

    const stored = await render.render("mermaid", "x");

    expect(stored).toEqual({
      ok: false,
      error: {
        code: "unavailable",
        message: "the mermaid compiler did not finish: timed out after 60000 ms",
      },
    });
  });

  test("a compiler that exits clean but wrote nothing is an internal error", async () => {
    const { render } = setup();

    const stored = await render.render("mermaid", "x");

    expect(stored).toMatchObject({ ok: false, error: { code: "internal" } });
    expect(stored.ok ? "" : stored.error.message).toStartWith(
      "the mermaid compiler finished but wrote no image (ENOENT",
    );
  });
});
