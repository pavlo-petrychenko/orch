import { Service } from "@/core/base/service.base.ts";
import { HookEnvelopeSchema } from "@/core/schemas/hookEnvelope.schema.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";

const SPOOLED = ".json";

/** On boot, hands every hook event `orch hook` spooled while the daemon was down to
 * its hook, oldest first, marked `replayed` so no gate answers a session long past.
 * Each file is deleted once handled; a file that cannot be read is logged and deleted
 * too, since reading it again cannot help. */
export class SpoolReplayService extends Service {
  async replay(): Promise<number> {
    const { fs, logger } = this.gateways;
    const dir = this.ctx.paths.spool;
    const names = (await fs.exists(dir)) ? await fs.readDir(dir) : [];
    // `<receivedAtMs>-<pid>.json`: the time sorts the files in arrival order.
    const spooled = names.filter((name) => name.endsWith(SPOOLED)).toSorted();
    const replayed = await spooled.reduce(
      (previous, name) =>
        previous.then(async (count) => count + (await this.replayOne(name))),
      Promise.resolve(0),
    );
    if (replayed > 0) logger.info(`replayed ${replayed} spooled hook event(s)`);
    return replayed;
  }

  /** 1 when the file held an event, 0 when it was unreadable; deleted either way. */
  private async replayOne(name: string): Promise<number> {
    const { fs, logger } = this.gateways;
    const path = joinAbs(this.ctx.paths.spool, name);
    let replayed = 0;
    try {
      const envelope = HookEnvelopeSchema.parse(JSON.parse(await fs.readFile(path)));
      const handled = await this.ctx.registry.invokeHook(this.ctx, {
        event: envelope.event,
        payload: { ...envelope, replayed: true },
      });
      if (!handled.ok && handled.error.code !== "not_found") {
        logger.warn(`spool ${name}: ${handled.error.message}`);
      }
      replayed = 1;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.error(`spool ${name} is unreadable, dropped: ${reason}`);
    }
    await fs.remove(path);
    return replayed;
  }
}
