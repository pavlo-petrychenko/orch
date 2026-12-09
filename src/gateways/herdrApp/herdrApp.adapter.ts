import {
  HerdrAppErrorReplySchema,
  SpaceNewReplySchema,
} from "@/core/schemas/herdrApp.schema.ts";
import { JsonValueSchema } from "@/core/schemas/json.schema.ts";
import type { JsonRecord, JsonValue } from "@/core/types/json.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type { Proc } from "@/gateways/process/process.typedefs.ts";

import type {
  HerdrApp,
  HerdrAppError,
  SpaceHandle,
  SpaceSpec,
} from "./herdrApp.typedefs.ts";

const CALL_TIMEOUT_MS = 15_000;

function failure(message: string): Result<never, HerdrAppError> {
  return { ok: false, error: { message } };
}

function parseJson(text: string): JsonValue {
  try {
    const parsed = JsonValueSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** What `Proc.run` returns for a binary it cannot start. */
const COMMAND_NOT_FOUND_EXIT_CODE = 127;

/** The real `HerdrApp`: each call is one `herdr-app do <command> '<json>'`. The app
 * talks to the window of whatever `HERDR_APP_HOME` this process inherited. */
export class HerdrAppAdapter implements HerdrApp {
  private located: string | null = null;

  /** The command runs by its absolute path: orchd under launchd has a PATH without
   * `~/.local/bin`, so a bare `herdr-app` would fail with exit 127. */
  constructor(
    private readonly proc: Proc,
    private readonly bin: string,
  ) {}

  async spaceNew(spec: SpaceSpec): Promise<Result<SpaceHandle, HerdrAppError>> {
    const space = {
      name: spec.name,
      folder: spec.folder,
      argv: [...spec.argv],
      focus: spec.focus === "focus",
    };
    const params = spec.task === null ? space : { ...space, task: spec.task };
    const reply = await this.run("space.new", params);
    if (!reply.ok) return reply;
    const parsed = SpaceNewReplySchema.safeParse(reply.value);
    if (!parsed.success) return failure(`unexpected space.new reply`);
    return {
      ok: true,
      value: { spaceId: parsed.data.space, terminalId: parsed.data.terminal },
    };
  }

  async spaceClose(spaceId: string): Promise<Result<void, HerdrAppError>> {
    const reply = await this.run("space.close", { id: spaceId, confirmed: true });
    return reply.ok ? { ok: true, value: undefined } : reply;
  }

  async layoutSwitch(layout: string): Promise<Result<void, HerdrAppError>> {
    const reply = await this.run("layout.switch", { name: layout });
    return reply.ok ? { ok: true, value: undefined } : reply;
  }

  private async run(
    command: string,
    params: JsonRecord,
  ): Promise<Result<JsonValue, HerdrAppError>> {
    let result;
    try {
      this.located ??= this.proc.locate(this.bin) ?? this.bin;
      result = await this.proc.run(
        this.located,
        ["do", command, JSON.stringify(params)],
        { timeoutMs: CALL_TIMEOUT_MS },
      );
    } catch (error) {
      return failure(error instanceof Error ? error.message : String(error));
    }
    const reply = parseJson(result.stdout);
    const refused = HerdrAppErrorReplySchema.safeParse(reply);
    if (refused.success) return failure(`${command}: ${refused.data.error}`);
    if (result.exitCode === COMMAND_NOT_FOUND_EXIT_CODE) {
      return failure(
        `${command}: cannot run "${this.located}" (${result.stderr.trim() || "not found"}); set herdr.app to its full path`,
      );
    }
    if (result.exitCode !== 0) {
      const said = (result.stderr || result.stdout).trim();
      return failure(`${command} exited ${result.exitCode}: ${said}`);
    }
    return { ok: true, value: reply };
  }
}
