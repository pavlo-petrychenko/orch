import {
  HC_TERMINAL_ID_ENV,
  HOOK_WAIT_MARGIN_S,
  MS_PER_SECOND,
  PERMISSION_REQUEST_EVENT,
} from "@/cli/cli.constants.ts";
import type { ClientError, OrchRpcClient } from "@/cli/rpc.client.ts";
import type { Config } from "@/core/schemas/config.schema.ts";
import {
  HookEnvelopeSchema,
  HookIngestReplySchema,
} from "@/core/schemas/hookEnvelope.schema.ts";
import type { HookEnvelope } from "@/core/schemas/hookEnvelope.schema.ts";
import { JsonValueSchema } from "@/core/schemas/json.schema.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { OrchPaths } from "@/core/types/paths.typedefs.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";
import { describeIssues } from "@/core/utils/zod.utils.ts";
import type { Gateways } from "@/gateways/gateways.typedefs.ts";

const HOOK_EXIT_CODE = 0;

/** The few ports a hook process needs; building only these keeps its start fast. */
export type HookGateways = Pick<
  Gateways,
  "fs" | "clock" | "env" | "logger" | "proc" | "stdio" | "rpcSocket"
>;

/** A daemon that is down, slow or from another build is a reason to keep the event for
 * later; one that read the envelope and rejected it is not, since replaying would be
 * rejected again. */
function isWorthSpooling(error: ClientError): boolean {
  if (error.kind === "daemon_down") return true;
  return error.code === "protocol_mismatch" || error.code === "unavailable";
}

/** `orch hook <event>`: read Claude's JSON from stdin, forward it to the daemon, and
 * under no circumstances disturb the session. Whatever goes wrong is logged, an event
 * the daemon could not take is written to the spool folder, and the exit code is 0. */
export class HookRuntime {
  constructor(
    private readonly gateways: HookGateways,
    private readonly paths: OrchPaths,
    private readonly config: Config,
    private readonly client: OrchRpcClient,
  ) {}

  async run(eventName: string): Promise<void> {
    const { logger, stdio } = this.gateways;
    try {
      const envelope = await this.buildEnvelope(eventName);
      // Outside Herdr no terminal can be owned, so there is nothing to ask.
      if (envelope === null || envelope.terminalId === null) return;
      const sent = await this.client.call(
        "hook.ingest",
        envelope,
        this.timeoutFor(eventName),
      );
      if (sent.ok) {
        this.answer(sent.value);
        return;
      }
      if (isWorthSpooling(sent.error)) {
        logger.warn(
          `hook ${eventName}: daemon unavailable, spooling (${sent.error.message})`,
        );
        await this.spool(envelope);
        return;
      }
      logger.error(`hook ${eventName}: daemon rejected the event: ${sent.error.message}`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.error(`hook ${eventName} failed: ${reason}`);
    } finally {
      stdio.exit(HOOK_EXIT_CODE);
    }
  }

  /** A permission prompt waits for a person, so its hook is given the whole wait. */
  private timeoutFor(eventName: string): number {
    if (eventName !== PERMISSION_REQUEST_EVENT) return this.config.hook.socketTimeoutMs;
    return (this.config.events.permissionWaitS + HOOK_WAIT_MARGIN_S) * MS_PER_SECOND;
  }

  /** Prints the decision for Claude Code, if the hook made one. A reply orch cannot
   * read is no decision. */
  private answer(reply: JsonValue): void {
    const parsed = HookIngestReplySchema.safeParse(reply);
    const claude = parsed.success ? (parsed.data.result?.claude ?? null) : null;
    if (claude !== null) this.gateways.stdio.write(JSON.stringify(claude));
  }

  private async buildEnvelope(eventName: string): Promise<HookEnvelope | null> {
    const { stdio, env, clock, logger } = this.gateways;
    const text = await stdio.readStdin();
    const envelope = HookEnvelopeSchema.safeParse({
      event: eventName,
      terminalId: env.get(HC_TERMINAL_ID_ENV) ?? null,
      receivedAtMs: clock.nowMs(),
      payload: this.decodePayload(text),
    });
    if (!envelope.success) {
      logger.error(`hook ${eventName}: not forwarded: ${describeIssues(envelope.error)}`);
      return null;
    }
    return envelope.data;
  }

  /** Claude sends one JSON document. Anything else is kept as its raw text, so a
   * format change shows up in the spool instead of silently vanishing. */
  private decodePayload(text: string): HookEnvelope["payload"] {
    try {
      return JsonValueSchema.parse(JSON.parse(text));
    } catch {
      return { raw: text };
    }
  }

  private async spool(envelope: HookEnvelope): Promise<void> {
    const { fs, proc } = this.gateways;
    try {
      await fs.mkdir(this.paths.spool);
      const name = `${envelope.receivedAtMs}-${proc.currentPid()}.json`;
      const finalPath = joinAbs(this.paths.spool, name);
      const tempPath = joinAbs(this.paths.spool, `${name}.tmp`);
      await fs.writeFile(tempPath, `${JSON.stringify(envelope)}\n`);
      await fs.rename(tempPath, finalPath);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.gateways.logger.error(`hook ${envelope.event}: could not spool: ${reason}`);
    }
  }
}
