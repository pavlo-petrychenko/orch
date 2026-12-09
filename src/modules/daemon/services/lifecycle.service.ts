import { Service } from "@/core/base/service.base.ts";
import { ORCH_VERSION } from "@/core/constants/version.constants.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { checkSocketPath } from "@/core/utils/paths.utils.ts";
import type { RpcServerHandle } from "@/gateways/rpcSocket/rpcSocket.typedefs.ts";
import type { Sqlite } from "@/gateways/sqlite/sqlite.typedefs.ts";
import {
  AgentsService,
  TerminalWatchService,
  TrustWatchService,
  WorktreeJobService,
} from "@/modules/agents/index.ts";
import { BoardWriterService } from "@/modules/board/index.ts";
import {
  HOME_DIR_MODE,
  META_DAEMON_PID,
  META_DAEMON_STARTED_AT,
  META_DAEMON_VERSION,
  MIGRATIONS,
} from "@/modules/daemon/constants/migrations.constants.ts";
import { DaemonMetaRepository } from "@/modules/daemon/repositories/daemonMeta.repository.ts";
import { LockService } from "@/modules/daemon/services/lock.service.ts";
import { MigrateService } from "@/modules/daemon/services/migrate.service.ts";
import { RpcServerService } from "@/modules/daemon/services/rpcServer.service.ts";
import { SpoolReplayService } from "@/modules/daemon/services/spoolReplay.service.ts";
import {
  EventDeliveryService,
  EventDigestService,
  EventsService,
} from "@/modules/events/index.ts";
import { PermissionGateService } from "@/modules/gates/index.ts";
import { SupervisorService } from "@/modules/orchestrators/index.ts";
import { type ChannelHandler, DispatcherService } from "@/modules/outbox/index.ts";
import { PlanReconcileService, PlanTailService } from "@/modules/planReview/index.ts";
import { PowerService } from "@/modules/power/index.ts";
import { StallScanService } from "@/modules/stalls/index.ts";
import {
  TelegramChannelService,
  TelegramPollerService,
} from "@/modules/telegram/index.ts";
import { TimerFiringService, TimerLoopService } from "@/modules/timers/index.ts";
import { OrchCommandService, WakeDeliveryService } from "@/modules/wakes/index.ts";

type Running = {
  readonly database: Sqlite;
  readonly server: RpcServerHandle;
};

/** Boots and stops one daemon: home folder, lock, migrations, socket, timer catch-up,
 * spool replay, then the loop (timers, outbox, power, terminal watch, orchestrator
 * supervisor, stall scan, daily digest, UI files, the plan event log, and Telegram replies
 * on a long poll of their own); the reverse on the way out.
 * Anything that
 * fails after the lock is taken releases it again, so a failed start never wedges the
 * next one. */
export class LifecycleService extends Service {
  private readonly lock = this.makeService(LockService);
  private readonly migrations = this.makeService(MigrateService);
  private readonly rpcServer = this.makeService(RpcServerService);
  private readonly meta = this.makeRepository(DaemonMetaRepository);
  private readonly timers = this.makeService(TimerFiringService);
  private readonly loop = this.makeService(TimerLoopService);
  private readonly power = this.makeService(PowerService).watch(
    this.makeService(AgentsService).activityProbe(),
  );
  private readonly spool = this.makeService(SpoolReplayService);
  private readonly terminals = this.makeService(TerminalWatchService);
  private readonly stalls = this.makeService(StallScanService);
  private readonly digest = this.makeService(EventDigestService);
  private readonly board = this.makeService(BoardWriterService);
  private readonly plans = this.makeService(PlanTailService);
  private readonly reconcile = this.makeService(PlanReconcileService);
  private readonly permissions = this.makeService(PermissionGateService);
  private readonly events = this.makeService(EventsService);
  private readonly dispatcher = this.makeService(DispatcherService).use(
    new Map<string, ChannelHandler>([
      ["wake", this.makeService(WakeDeliveryService)],
      ["telegram", this.makeService(TelegramChannelService)],
      ["worktree_job", this.makeService(WorktreeJobService)],
      ["deliver_message", this.makeService(EventDeliveryService)],
    ]),
  );
  private readonly telegramReplies = this.makeService(TelegramPollerService);
  private readonly supervisor = this.makeService(SupervisorService);
  private readonly trust = this.makeShared(TrustWatchService);
  private readonly command = this.makeShared(OrchCommandService);
  private running: Running | null = null;

  async start(): Promise<Result<void, OperationError>> {
    const { fs, clock, proc } = this.gateways;
    const { paths } = this.ctx;

    const socket = checkSocketPath(paths.socket);
    if (!socket.ok)
      return { ok: false, error: { code: "invalid_input", message: socket.error } };

    await fs.mkdir(paths.home);
    await fs.chmod(paths.home, HOME_DIR_MODE);
    // The texts typed into sessions name orch by this command, and some are built where
    // nothing can wait for a file.
    await this.command.refresh();

    const locked = await this.lock.acquire(paths.lock);
    if (!locked.ok) return locked;

    const database = this.gateways.openDatabase(paths.db);
    const migrated = this.migrations.migrate(database, MIGRATIONS);
    if (!migrated.ok) {
      await this.lock.release(paths.lock);
      return { ok: false, error: { code: "internal", message: migrated.error } };
    }

    // The lock is ours, so whatever socket file is left over belongs to a dead daemon.
    await fs.remove(paths.socket);
    const served = await this.rpcServer
      .onAfterCall(() => this.loop.nudge())
      .start(paths.socket);
    if (!served.ok) {
      await this.lock.release(paths.lock);
      return served;
    }

    this.meta.set(database, META_DAEMON_STARTED_AT, String(clock.nowMs()));
    this.meta.set(database, META_DAEMON_VERSION, ORCH_VERSION);
    this.meta.set(database, META_DAEMON_PID, String(proc.currentPid()));
    this.running = { database, server: served.value };
    this.timers.catchUp("boot");
    // Every hook that waited on one of these died with the old daemon.
    this.permissions.expireOrphans();
    // An Ask queued for a terminal that is gone would never be read.
    this.events.rerouteStranded();
    await this.spool.replay();
    this.loop.start([
      this.timers,
      this.dispatcher,
      this.power,
      this.terminals,
      this.supervisor,
      this.stalls,
      this.digest,
      this.board,
      this.plans,
      this.reconcile,
    ]);
    this.plans.start(() => this.loop.nudge());
    this.telegramReplies.start(() => this.loop.nudge());
    return { ok: true, value: undefined };
  }

  async stop(): Promise<void> {
    const running = this.running;
    if (running === null) return;
    this.running = null;
    await this.telegramReplies.stop();
    await this.loop.stop();
    this.plans.stop();
    this.terminals.stop();
    this.trust.stop();
    this.power.shutdown();
    const { paths } = this.ctx;
    await running.server.close();
    await this.gateways.fs.remove(paths.socket);
    await this.lock.release(paths.lock);
    running.database.close();
  }
}
