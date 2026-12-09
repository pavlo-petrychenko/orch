import { afterEach, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";

import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { type FetchLike, PlanReviewApiAdapter } from "./planReviewApi.adapter.ts";

let tempDir: TempDir | null = null;

afterEach(() => {
  tempDir?.remove();
  tempDir = null;
});

function serverFile(contents: string | null): AbsPath {
  tempDir = createTempDir("orch-prapi");
  const path = joinAbs(tempDir.path, "server.json");
  if (contents !== null) writeFileSync(path, contents);
  return path;
}

function replying(body: JsonValue, urls: string[] = [], status = 200): FetchLike {
  return (url, init) => {
    urls.push(`${init.method} ${url}`);
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
}

const down: FetchLike = () => Promise.reject(new Error("ECONNREFUSED"));

const REVIEW = {
  id: "r5",
  status: "pending",
  createdAt: "2026-12-07T15:37:34.536Z",
  projectKey: "work-aaaaaaaa.p-0fc0e1",
  version: 5,
  cwd: "/work",
  agent: { terminal: "t7b", harness: "claude-code" },
  extra: "ignored",
};

describe("PlanReviewApiAdapter.reviews", () => {
  test("asks the port in server.json for one terminal's reviews, with GET", async () => {
    const urls: string[] = [];
    const adapter = new PlanReviewApiAdapter(replying([REVIEW], urls));

    const got = await adapter.reviews(serverFile('{"port":4620,"pid":1}'), {
      terminal: "t7b",
    });

    expect(urls).toEqual(["GET http://localhost:4620/api/reviews?terminal=t7b"]);
    expect(got).toEqual({
      ok: true,
      value: [
        {
          reviewId: "r5",
          projectKey: "work-aaaaaaaa.p-0fc0e1",
          version: 5,
          status: "pending",
          terminal: "t7b",
          cwd: "/work",
          createdAt: Date.parse("2026-12-07T15:37:34.536Z"),
          url: "http://localhost:4620/?project=work-aaaaaaaa.p-0fc0e1&version=5&review=r5",
          reason: null,
        },
      ],
    });
  });

  test("a project filter asks by project key, and a review with no terminal has none", async () => {
    const urls: string[] = [];
    const { agent: _agent, ...bare } = REVIEW;
    const adapter = new PlanReviewApiAdapter(replying([bare], urls));

    const got = await adapter.reviews(serverFile('{"port":1}'), { project: "a b" });

    expect(urls).toEqual(["GET http://localhost:1/api/reviews?project=a%20b"]);
    expect(got.ok && got.value[0]?.terminal).toBeNull();
  });

  test("no server.json, or one with no port, means the server is not running", async () => {
    const adapter = new PlanReviewApiAdapter(replying([]));

    const missing = await adapter.reviews(serverFile(null), { terminal: "t" });
    const broken = await adapter.reviews(serverFile("{half"), { terminal: "t" });

    expect(!missing.ok && missing.error.kind).toBe("unavailable");
    expect(!broken.ok && broken.error.kind).toBe("unavailable");
  });

  test("a server that does not answer is unavailable; one that answers wrongly has failed", async () => {
    const file = serverFile('{"port":4620}');

    const refused = await new PlanReviewApiAdapter(down).reviews(file, { terminal: "t" });
    const bad = await new PlanReviewApiAdapter(replying({ error: "x" }, [], 500)).reviews(
      file,
      { terminal: "t" },
    );
    const odd = await new PlanReviewApiAdapter(replying({ not: "a list" })).reviews(
      file,
      {
        terminal: "t",
      },
    );

    expect(!refused.ok && refused.error.kind).toBe("unavailable");
    expect(!bad.ok && bad.error.kind).toBe("failed");
    expect(!odd.ok && odd.error.kind).toBe("failed");
  });
});

describe("PlanReviewApiAdapter.versionText", () => {
  test("a tree version gives the title of its root page", async () => {
    const urls: string[] = [];
    const adapter = new PlanReviewApiAdapter(
      replying(
        {
          n: 5,
          manifest: {
            root: "root",
            docs: [
              { slug: "a", title: "Other" },
              { slug: "root", title: "The plan" },
            ],
          },
        },
        urls,
      ),
    );

    const got = await adapter.versionText(serverFile('{"port":4620}'), "k.p-aaaaaa", 5);

    expect(urls).toEqual([
      "GET http://localhost:4620/api/projects/k.p-aaaaaa/versions/5",
    ]);
    expect(got).toEqual({ ok: true, value: { rootTitle: "The plan", markdown: null } });
  });

  test("a single-page version gives its markdown", async () => {
    const adapter = new PlanReviewApiAdapter(
      replying({ n: 1, markdown: "# Hi\n\nbody" }),
    );

    const got = await adapter.versionText(serverFile('{"port":4620}'), "k", 1);

    expect(got).toEqual({
      ok: true,
      value: { rootTitle: null, markdown: "# Hi\n\nbody" },
    });
  });
});
