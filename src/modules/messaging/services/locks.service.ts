import { Service } from "@/core/base/service.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { AgentsService } from "@/modules/agents/index.ts";
import {
  type Agent,
  AppendService,
  type Lock,
  ResourceLockRepository,
  lockKey,
  shortTime,
} from "@/modules/journal/index.ts";
import {
  MS_PER_MINUTE,
  QUEUE_GRACE_MS,
} from "@/modules/messaging/constants/messaging.constants.ts";
import type {
  LockAcquireOutput,
  LockReleaseOutput,
} from "@/modules/messaging/schemas/lock.schema.ts";
import { lockExpectation } from "@/modules/messaging/utils/lockExpectation.utils.ts";

const MS_PER_HOUR = 3_600_000;

/** Who may use a shared resource, one at a time, per orchestrator. The journal decides
 * who holds a lock and who is next (`resourceLock.reducer`); this asks it and tells the agent
 * what to do with the answer. */
export class LocksService extends Service {
  private readonly appender = this.makeService(AppendService);
  private readonly agentsService = this.makeService(AgentsService);
  private readonly locks = this.makeRepository(ResourceLockRepository);

  /** The longest TTL an agent may ask for, in milliseconds. */
  maxTtlMs(): number {
    return this.config.locks.maxTtlMin * MS_PER_MINUTE;
  }

  acquire(
    agent: Agent,
    name: string,
    reason: string,
    ttlMs: number,
  ): Result<LockAcquireOutput, OperationError> {
    const before = this.locks.byName(agent.orchestratorId, name);
    const appended = this.appender.append(
      {
        type: "LockRequested",
        orchestratorId: agent.orchestratorId,
        name,
        agentId: agent.id,
        agentName: agent.name,
        reason,
        ttlMs,
      },
      "lock:acquire",
    );
    const lock = appended.state.locks.get(lockKey(agent.orchestratorId, name)) ?? before;
    if (lock === null) {
      return err({ code: "internal", message: `lock "${name}" was not recorded` });
    }
    if (lock.holder?.agentId === agent.id) {
      const held = before?.holder?.agentId === agent.id;
      return ok({
        name,
        status: held ? "held" : "granted",
        holder: agent.name,
        position: null,
        expiresAt: lock.holder.expiresAt,
        message: `${held ? "you already hold" : "you hold"} lock "${name}" until ${shortTime(lock.holder.expiresAt)}; give it back with orch_lock_release when you are done`,
      });
    }
    return ok(this.queued(agent, lock));
  }

  release(agent: Agent, name: string): Result<LockReleaseOutput, OperationError> {
    const before = this.locks.byName(agent.orchestratorId, name);
    const holds = before?.holder?.agentId === agent.id;
    const waits = before?.queue.some((waiter) => waiter.agentId === agent.id) ?? false;
    if (!holds && !waits) {
      return err({
        code: "conflict",
        message: `you neither hold nor wait for lock "${name}"`,
      });
    }
    const appended = this.appender.append(
      {
        type: "LockReleased",
        orchestratorId: agent.orchestratorId,
        name,
        agentId: agent.id,
      },
      "lock:release",
    );
    this.stopWaiting(agent, name);
    const after = appended.state.locks.get(lockKey(agent.orchestratorId, name));
    const next = after?.holder?.agentName ?? null;
    if (!holds) {
      return ok({
        name,
        status: "left_line",
        holder: next,
        message: `you left the line for lock "${name}"`,
      });
    }
    return ok({
      name,
      status: "released",
      holder: next,
      message:
        next === null
          ? `lock "${name}" released; it is free`
          : `lock "${name}" released; ${next} has it now`,
    });
  }

  /** The agent is in line: it waits on the outside world until its turn, at the latest
   * when the holder and everyone ahead have used their whole time. */
  private queued(agent: Agent, lock: Lock): LockAcquireOutput {
    const index = lock.queue.findIndex((waiter) => waiter.agentId === agent.id);
    const ahead = lock.queue.slice(0, Math.max(index, 0));
    const now = this.gateways.clock.nowMs();
    const latest =
      (lock.holder?.expiresAt ?? now) +
      ahead.reduce((sum, waiter) => sum + waiter.ttlMs, 0) +
      QUEUE_GRACE_MS;
    const cap = now + this.config.agents.expectMaxH * MS_PER_HOUR;
    const by = Math.min(latest, cap);
    this.agentsService.observe(
      agent,
      { kind: "expect", what: lockExpectation(lock.name), by },
      "lock:queued",
    );
    const holder = lock.holder?.agentName ?? null;
    return {
      name: lock.name,
      status: "queued",
      holder,
      position: index + 1,
      expiresAt: lock.holder?.expiresAt ?? null,
      message: `lock "${lock.name}" is held by ${holder ?? "someone"}; you are number ${index + 1} in line. Do not poll: end your turn or do other work. orch tells you when it is yours, and wakes your orchestrator if that has not happened by ${shortTime(by)}`,
    };
  }

  /** An agent that leaves the line no longer waits for it. */
  private stopWaiting(agent: Agent, name: string): void {
    if (
      agent.state === "waiting_external" &&
      agent.expectation?.what === lockExpectation(name)
    ) {
      this.agentsService.observe(agent, { kind: "prompt", byPerson: false }, "lock:left");
    }
  }
}
