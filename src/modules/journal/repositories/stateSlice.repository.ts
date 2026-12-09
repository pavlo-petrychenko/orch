import { Repository } from "@/core/base/repository.base.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { Agent } from "@/modules/journal/entities/agent.entity.ts";
import type { Grant } from "@/modules/journal/entities/grant.entity.ts";
import type { Message } from "@/modules/journal/entities/message.entity.ts";
import type { Orchestrator } from "@/modules/journal/entities/orchestrator.entity.ts";
import type { QueueEvent } from "@/modules/journal/entities/queueEvent.entity.ts";
import { type Lock, lockKey } from "@/modules/journal/entities/resourceLock.entity.ts";
import type { TerminalRest } from "@/modules/journal/entities/terminalRest.entity.ts";
import type { Wake } from "@/modules/journal/entities/wake.entity.ts";
import type { WakeChain } from "@/modules/journal/entities/wakeChain.entity.ts";
import type { DomainEvent } from "@/modules/journal/schemas/domainEvent.schema.ts";
import type { DomainState } from "@/modules/journal/types/journal.typedefs.ts";
import { entityKey } from "@/modules/journal/utils/entityKey.utils.ts";

import { AgentRepository } from "./agent.repository.ts";
import { GrantRepository } from "./grant.repository.ts";
import { MessageRepository } from "./message.repository.ts";
import { ProjectionsRepository } from "./projections.repository.ts";
import { QueueEventRepository } from "./queueEvent.repository.ts";
import { ResourceLockRepository } from "./resourceLock.repository.ts";

const UPSERT_ORCHESTRATOR = `INSERT INTO orchestrators (id, name, terminal_id, version, created_at,
  updated_at, home, workspace, scope, session_id, launch, space_id, argv, archived_at, closed_at, start_error, start_failures, start_failed_at, state)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET name = excluded.name, terminal_id = excluded.terminal_id,
  version = excluded.version, updated_at = excluded.updated_at, home = excluded.home,
  workspace = excluded.workspace, scope = excluded.scope, session_id = excluded.session_id,
  launch = excluded.launch, space_id = excluded.space_id, argv = excluded.argv,
  archived_at = excluded.archived_at, closed_at = excluded.closed_at,
  start_error = excluded.start_error, start_failures = excluded.start_failures,
  start_failed_at = excluded.start_failed_at,
  state = excluded.state`;

const UPSERT_WAKE = `INSERT INTO wakes (id, orch_id, reason, entity, entity_version, body, created_at,
  delivered_at, acked_at, sends, version)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET delivered_at = excluded.delivered_at, acked_at = excluded.acked_at,
  sends = excluded.sends, version = excluded.version`;

const UPSERT_CHAIN = `INSERT INTO wake_chains (orch_id, started_at, step, pings, version)
VALUES (?, ?, ?, ?, ?)
ON CONFLICT(orch_id) DO UPDATE SET started_at = excluded.started_at, step = excluded.step,
  pings = excluded.pings, version = excluded.version`;

const UPSERT_TERMINAL = `INSERT INTO terminal_rest (terminal_id, state, changed_at, version)
VALUES (?, ?, ?, ?)
ON CONFLICT(terminal_id) DO UPDATE SET state = excluded.state, changed_at = excluded.changed_at,
  version = excluded.version`;

/** Children first, so foreign keys never point at a deleted parent. */
const CLEAR_PROJECTIONS = [
  "DELETE FROM messages",
  "DELETE FROM grants",
  "DELETE FROM locks",
  "DELETE FROM queue_events",
  "DELETE FROM wakes",
  "DELETE FROM wake_chains",
  "DELETE FROM terminal_rest",
  "DELETE FROM agents",
  "DELETE FROM orchestrators",
];

/** The `state` column: what `orch list` and the UI show without decoding the rest. */
function orchestratorState(orchestrator: Orchestrator): string {
  if (orchestrator.archivedAt !== null) return "archived";
  return orchestrator.terminalId === null && orchestrator.managed !== null
    ? "starting"
    : "running";
}

function jsonOrNull(value: JsonValue): string | null {
  return value === null ? null : JSON.stringify(value);
}

function changed<T>(
  before: ReadonlyMap<string, T>,
  after: ReadonlyMap<string, T>,
): readonly T[] {
  return [...after.entries()]
    .filter(([key, value]) => before.get(key) !== value)
    .map(([, value]) => value);
}

/** Loads the part of the state one event can touch, and writes back what a reduction
 * changed. An orchestrator always comes with its chain and all its open wakes, because
 * the ack chain decides on all of them together. */
export class StateSliceRepository extends Repository {
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly agentRows = this.makeRepository(AgentRepository);
  private readonly eventRows = this.makeRepository(QueueEventRepository);
  private readonly messageRows = this.makeRepository(MessageRepository);
  private readonly grantRows = this.makeRepository(GrantRepository);
  private readonly lockRows = this.makeRepository(ResourceLockRepository);

  load(event: DomainEvent): DomainState {
    const orchestratorIds = new Set<string>();
    const wakes = new Map<string, Wake>();
    const terminals = new Map<string, TerminalRest>();
    const agents = new Map<string, Agent>();
    const events = new Map<string, QueueEvent>();
    const messages = new Map<string, Message>();
    const locks = new Map<string, Lock>();
    const addWakes = (found: readonly Wake[]) => {
      for (const wake of found) wakes.set(wake.id, wake);
    };
    switch (event.type) {
      case "OrchestratorRegistered":
      case "WakesFlushDue":
      case "WakeChainDue":
        orchestratorIds.add(event.orchestratorId);
        break;
      case "WakeRaised":
        orchestratorIds.add(event.orchestratorId);
        addWakes(this.sameEntity(event.entity, event.entityVersion));
        break;
      case "WakeMeFired":
        if (event.orchestratorId !== null) orchestratorIds.add(event.orchestratorId);
        addWakes(this.sameEntity(entityKey("wakeme", String(event.requestSeq)), 0));
        break;
      case "WakesAcked": {
        const named = this.projections.wakesByIds(event.wakeIds);
        addWakes(named);
        for (const wake of named) orchestratorIds.add(wake.orchestratorId);
        break;
      }
      case "TerminalBusy":
      case "TerminalAtRest": {
        const rest = this.projections.terminalRest(event.terminalId);
        if (rest !== null) terminals.set(rest.terminalId, rest);
        break;
      }
      case "PersonActive":
        break;
      case "OrchestratorTerminalLost":
      case "OrchestratorRenamed":
      case "AgentAdopted":
      case "OrchestratorCreated":
      case "OrchestratorStarted":
      case "OrchestratorStartFailed":
      case "OrchestratorArchived":
      case "OrchestratorClosed":
        orchestratorIds.add(event.orchestratorId);
        break;
      case "AgentSpawnRequested": {
        orchestratorIds.add(event.orchestratorId);
        const agent = this.agentRows.byId(event.agentId);
        if (agent !== null) agents.set(agent.id, agent);
        break;
      }
      case "AgentReleased":
      case "AgentClosed": {
        const agent = this.agentRows.byId(event.agentId);
        if (agent !== null) agents.set(agent.id, agent);
        for (const lock of this.lockRows.involving(event.agentId)) {
          locks.set(lockKey(lock.orchestratorId, lock.name), lock);
        }
        break;
      }
      case "AgentRenamed":
      case "AgentObserved":
      case "AgentStarted":
      case "AgentDeadlineDue": {
        const agent = this.agentRows.byId(event.agentId);
        if (agent === null) break;
        agents.set(agent.id, agent);
        if (event.type !== "AgentDeadlineDue") break;
        orchestratorIds.add(agent.orchestratorId);
        addWakes(this.sameEntity(entityKey("agent", agent.id), agent.version));
        break;
      }
      case "EventCreated":
      case "EventUpdated":
      case "EventReopened":
      case "EventAnswered":
      case "AnswerDelivered":
      case "AnswerKeptOpen":
      case "EventResolved":
      case "EventExpired":
      case "EventSnoozed":
      case "EventSnoozeDue":
      case "EventStaleDue":
      case "EventKept":
      case "EventRemoveDue":
      case "EventPingDue":
      case "EventAsked":
      case "AskDelivered":
      case "EventHandedBack": {
        const found = this.eventRows.byId(event.eventId);
        if (found !== null) events.set(found.id, found);
        break;
      }
      case "EventHandBackDue": {
        const found = this.eventRows.byId(event.eventId);
        if (found === null) break;
        events.set(found.id, found);
        const agent = found.agentId === null ? null : this.agentRows.byId(found.agentId);
        if (agent !== null) agents.set(agent.id, agent);
        orchestratorIds.add(found.orchestratorId);
        addWakes(this.sameEntity(entityKey("event", found.id), found.version));
        break;
      }
      case "EventsReassigned":
        for (const id of [event.fromAgentId, event.toAgentId]) {
          const agent = this.agentRows.byId(id);
          if (agent !== null) agents.set(agent.id, agent);
        }
        for (const moving of this.eventRows.liveOfAgent(event.fromAgentId)) {
          events.set(moving.id, moving);
        }
        break;
      case "EventDigestDue":
        for (const open of this.eventRows.openOfPriority(3)) events.set(open.id, open);
        break;
      case "MessageDelivered": {
        const found = this.messageRows.byId(event.messageId);
        if (found !== null) messages.set(found.id, found);
        break;
      }
      case "LockRequested":
      case "LockReleased":
      case "LockExpiryDue": {
        const found = this.lockRows.byName(event.orchestratorId, event.name);
        if (found !== null) locks.set(lockKey(found.orchestratorId, found.name), found);
        break;
      }
      case "WakeMeRequested":
      case "MessageSent":
      case "GrantRecorded":
        break;
    }
    const orchestrators = new Map<string, Orchestrator>();
    const chains = new Map<string, WakeChain>();
    for (const id of orchestratorIds) {
      const orchestrator = this.projections.orchestratorById(id);
      if (orchestrator === null) continue;
      orchestrators.set(id, orchestrator);
      const chain = this.projections.chain(id);
      if (chain !== null) chains.set(id, chain);
      addWakes(this.projections.openWakes(id));
    }
    return {
      orchestrators,
      chains,
      wakes,
      terminals,
      agents,
      events,
      messages,
      grants: new Map<string, Grant>(),
      locks,
    };
  }

  /** Writes every entity whose object the reduction replaced. */
  save(before: DomainState, after: DomainState): void {
    for (const orchestrator of changed(before.orchestrators, after.orchestrators)) {
      const managed = orchestrator.managed;
      this.database.run(UPSERT_ORCHESTRATOR, [
        orchestrator.id,
        orchestrator.name,
        orchestrator.terminalId,
        orchestrator.version,
        orchestrator.createdAt,
        orchestrator.updatedAt,
        managed?.home ?? null,
        managed?.workspace ?? null,
        JSON.stringify(managed?.scope ?? []),
        managed?.sessionId ?? null,
        jsonOrNull(managed?.launch ?? null),
        managed?.spaceId ?? null,
        jsonOrNull(managed?.argv ?? null),
        orchestrator.archivedAt,
        orchestrator.closedAt,
        orchestrator.startFailure?.error ?? null,
        orchestrator.startFailure?.failures ?? 0,
        orchestrator.startFailure?.at ?? null,
        orchestratorState(orchestrator),
      ]);
    }
    for (const chain of changed(before.chains, after.chains)) {
      this.database.run(UPSERT_CHAIN, [
        chain.orchestratorId,
        chain.startedAt,
        chain.step,
        chain.pings,
        chain.version,
      ]);
    }
    for (const wake of changed(before.wakes, after.wakes)) {
      this.database.run(UPSERT_WAKE, [
        wake.id,
        wake.orchestratorId,
        wake.reason,
        wake.entity,
        wake.entityVersion,
        wake.body,
        wake.createdAt,
        wake.deliveredAt,
        wake.ackedAt,
        wake.sends,
        wake.version,
      ]);
    }
    for (const terminal of changed(before.terminals, after.terminals)) {
      this.database.run(UPSERT_TERMINAL, [
        terminal.terminalId,
        terminal.state,
        terminal.changedAt,
        terminal.version,
      ]);
    }
    for (const agent of changed(before.agents, after.agents)) this.agentRows.save(agent);
    for (const event of changed(before.events, after.events)) this.eventRows.save(event);
    for (const message of changed(before.messages, after.messages)) {
      this.messageRows.save(message);
    }
    for (const grant of changed(before.grants, after.grants)) this.grantRows.save(grant);
    for (const lock of changed(before.locks, after.locks)) this.lockRows.save(lock);
  }

  clear(): void {
    for (const sql of CLEAR_PROJECTIONS) this.database.run(sql, []);
  }

  private sameEntity(entity: string, entityVersion: number): readonly Wake[] {
    const found = this.projections.wakeByEntity(entity, entityVersion);
    return found === null ? [] : [found];
  }
}
