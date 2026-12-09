import { Service } from "@/core/base/service.base.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";
import {
  ACTIVITY_LIMIT,
  ACTIVITY_WINDOW_MS,
  BOARD_EVENTS_DIR,
  BOARD_FILE,
  BOARD_HEARTBEAT_MS,
  JSON_SUFFIX,
  TEMP_SUFFIX,
} from "@/modules/board/constants/board.constants.ts";
import type { Board } from "@/modules/board/schemas/board.schema.ts";
import { buildBoard } from "@/modules/board/utils/boardSnapshot.utils.ts";
import { EventsService, type EventView, toView } from "@/modules/events/index.ts";
import {
  AgentRepository,
  EventLogRepository,
  ResourceLockRepository,
  ProjectionsRepository,
  QueueEventRepository,
  type QueueEvent,
  type TerminalRest,
} from "@/modules/journal/index.ts";

const INDENT = 2;

/** Keeps `~/.orch/ui/board.json` and `ui/events/<id>.json` current for the UI. The UI
 * only reads: orch is the one writer, and every file is written whole to a temporary
 * name and renamed, so a reader never sees half a file. A loop ticker, run after the
 * timers so what they changed is in the same snapshot. It builds the board only when the
 * event log has moved, and writes nothing that reads the same as what is on disk, except
 * a heartbeat: `writtenAt` is renewed every 30 s, so a UI can tell a quiet daemon from a
 * dead one. */
export class BoardWriterService extends Service {
  readonly name = "board";
  private readonly log = this.makeRepository(EventLogRepository);
  private readonly rows = this.makeRepository(QueueEventRepository);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly locks = this.makeRepository(ResourceLockRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly events = this.makeService(EventsService);
  private lastRev: number | null = null;
  private lastWriteAt: number | null = null;
  private lastBody = "";
  private readonly written = new Map<string, string>();

  nextDueAt(): number | null {
    return this.lastWriteAt === null ? null : this.lastWriteAt + BOARD_HEARTBEAT_MS;
  }

  async tick(): Promise<void> {
    const rev = this.log.latestSeq();
    const now = this.gateways.clock.nowMs();
    const beat =
      this.lastWriteAt === null || now - this.lastWriteAt >= BOARD_HEARTBEAT_MS;
    if (rev === this.lastRev && !beat) return;
    const live = this.rows.live(null);
    const finished = this.rows.finishedSince(now - ACTIVITY_WINDOW_MS, ACTIVITY_LIMIT);
    const orchestrators = this.projections.orchestrators();
    const rests = new Map<string, TerminalRest>(
      orchestrators.flatMap((orchestrator) => {
        const terminalId = orchestrator.terminalId;
        const rest =
          terminalId === null ? null : this.projections.terminalRest(terminalId);
        return terminalId === null || rest === null ? [] : [[terminalId, rest] as const];
      }),
    );
    const board = buildBoard({
      rev,
      at: now,
      personName: this.config.person.name,
      orchestrators,
      workspaces: this.config.workspaces,
      rests,
      agents: this.agents.live(),
      locks: this.locks.busy(null),
      live,
      finished,
      sourceOf: (event) => this.events.sourceOf(event),
    });
    await this.writeEvents([...live, ...finished]);
    const body = JSON.stringify({ ...board, rev: 0, at: 0, writtenAt: 0 });
    if (body !== this.lastBody || beat) {
      await this.writeAtomically(this.ctx.paths.ui, BOARD_FILE, this.pretty(board));
      this.lastBody = body;
      this.lastWriteAt = now;
    }
    this.lastRev = rev;
  }

  private eventsDir(): AbsPath {
    return joinAbs(this.ctx.paths.ui, BOARD_EVENTS_DIR);
  }

  private pretty(value: Board | EventView): string {
    return `${JSON.stringify(value, null, INDENT)}\n`;
  }

  /** One file per event on the board, rewritten whenever its view changed (an Ask or a
   * reply moves no version, so the version alone is not enough), and the files of events
   * that left the board removed. */
  private async writeEvents(shown: readonly QueueEvent[]): Promise<void> {
    const dir = this.eventsDir();
    await this.gateways.fs.mkdir(dir);
    const bodies = shown.map((event) => ({
      id: event.id,
      body: this.pretty(toView(event, this.events.sourceOf(event))),
    }));
    const changed = bodies.filter(({ id, body }) => this.written.get(id) !== body);
    await Promise.all(
      changed.map(({ id, body }) =>
        this.writeAtomically(dir, `${id}${JSON_SUFFIX}`, body),
      ),
    );
    for (const { id, body } of changed) this.written.set(id, body);
    const keep = new Set(shown.map((event) => `${event.id}${JSON_SUFFIX}`));
    const present = await this.gateways.fs.readDir(dir);
    await Promise.all(
      present
        .filter((name) => name.endsWith(JSON_SUFFIX) && !keep.has(name))
        .map((name) => this.gateways.fs.remove(joinAbs(dir, name))),
    );
    for (const id of this.written.keys()) {
      if (!keep.has(`${id}${JSON_SUFFIX}`)) this.written.delete(id);
    }
  }

  private async writeAtomically(dir: AbsPath, name: string, text: string): Promise<void> {
    const { fs } = this.gateways;
    const temp = joinAbs(dir, `.${name}${TEMP_SUFFIX}`);
    await fs.writeFile(temp, text);
    await fs.rename(temp, joinAbs(dir, name));
  }
}
