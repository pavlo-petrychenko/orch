import { TELEGRAM_DEFAULT_TARGET } from "@/modules/journal/constants/journal.constants.ts";
import {
  type ManagedOrchestrator,
  type Orchestrator,
} from "@/modules/journal/entities/orchestrator.entity.ts";
import type {
  DomainEvent,
  TelegramPayload,
} from "@/modules/journal/schemas/domainEvent.schema.ts";
import type {
  DomainState,
  ReduceResult,
} from "@/modules/journal/types/journal.typedefs.ts";
import { withOrchestrator } from "@/modules/journal/utils/domainState.utils.ts";

type Registered = Extract<DomainEvent, { type: "OrchestratorRegistered" }>;
type TerminalLost = Extract<DomainEvent, { type: "OrchestratorTerminalLost" }>;
type Created = Extract<DomainEvent, { type: "OrchestratorCreated" }>;
type Started = Extract<DomainEvent, { type: "OrchestratorStarted" }>;
type StartFailed = Extract<DomainEvent, { type: "OrchestratorStartFailed" }>;

function unchanged(state: DomainState): ReduceResult {
  return { state, effects: [] };
}

function bumped(
  existing: Orchestrator,
  changes: Partial<Orchestrator>,
  now: number,
): Orchestrator {
  return { ...existing, ...changes, version: existing.version + 1, updatedAt: now };
}

/** Registering again updates the name and terminal: a restarted orchestrator keeps
 * its id. */
export function reduceOrchestratorRegistered(
  state: DomainState,
  event: Registered,
  now: number,
): ReduceResult {
  const existing = state.orchestrators.get(event.orchestratorId);
  if (existing?.name === event.name && existing.terminalId === event.terminalId) {
    return { state, effects: [] };
  }
  return {
    state: withOrchestrator(state, {
      id: event.orchestratorId,
      name: event.name,
      terminalId: event.terminalId,
      managed: existing?.managed ?? null,
      archivedAt: existing?.archivedAt ?? null,
      closedAt: existing?.closedAt ?? null,
      startFailure: existing?.startFailure ?? null,
      version: (existing?.version ?? 0) + 1,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }),
    effects: [],
  };
}

export function reduceOrchestratorRenamed(
  state: DomainState,
  orchestratorId: string,
  name: string,
  now: number,
): ReduceResult {
  const existing = state.orchestrators.get(orchestratorId);
  if (existing === undefined || existing.name === name) return { state, effects: [] };
  return {
    state: withOrchestrator(state, {
      ...existing,
      name,
      version: existing.version + 1,
      updatedAt: now,
    }),
    effects: [],
  };
}

/** The orchestrator's own terminal is gone. Clearing the terminal makes a second
 * report of the same loss a no-op; the next `register` or start sets it again. One
 * orch supervises is started again by the supervisor; for any other nobody can wake
 * it, so the person hears at once. */
export function reduceOrchestratorTerminalLost(
  state: DomainState,
  event: TerminalLost,
  now: number,
): ReduceResult {
  const existing = state.orchestrators.get(event.orchestratorId);
  if (existing?.terminalId !== event.terminalId) return { state, effects: [] };
  const cleared = withOrchestrator(state, bumped(existing, { terminalId: null }, now));
  if (existing.managed !== null || existing.closedAt !== null) return unchanged(cleared);
  const payload: TelegramPayload = {
    kind: "orchestrator_lost",
    orchestratorId: existing.id,
    name: existing.name,
    terminalId: event.terminalId,
  };
  return {
    state: cleared,
    effects: [
      {
        kind: "outbox",
        channel: "telegram",
        target: TELEGRAM_DEFAULT_TARGET,
        payload,
        nextAt: now,
      },
    ],
  };
}

/** `orch new`: the orchestrator exists before its session does. */
export function reduceOrchestratorCreated(
  state: DomainState,
  event: Created,
  now: number,
): ReduceResult {
  if (state.orchestrators.has(event.orchestratorId)) return unchanged(state);
  const managed: ManagedOrchestrator = {
    home: event.home,
    workspace: event.workspace,
    scope: event.scope,
    sessionId: event.sessionId,
    launch: event.launch,
    spaceId: null,
    argv: null,
  };
  return unchanged(
    withOrchestrator(state, {
      id: event.orchestratorId,
      name: event.name,
      terminalId: null,
      managed,
      archivedAt: null,
      closedAt: null,
      startFailure: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    }),
  );
}

/** Its session runs in a new terminal: the first start or a restart. */
export function reduceOrchestratorStarted(
  state: DomainState,
  event: Started,
  now: number,
): ReduceResult {
  const existing = state.orchestrators.get(event.orchestratorId);
  const before = existing?.managed ?? null;
  if (existing === undefined || before === null || existing.archivedAt !== null) {
    return unchanged(state);
  }
  const managed = { ...before, spaceId: event.spaceId, argv: event.argv };
  return unchanged(
    withOrchestrator(
      state,
      bumped(
        existing,
        { terminalId: event.terminalId, managed, startFailure: null },
        now,
      ),
    ),
  );
}

/** A start that did not work: what went wrong, and how many in a row. */
export function reduceOrchestratorStartFailed(
  state: DomainState,
  event: StartFailed,
  now: number,
): ReduceResult {
  const existing = state.orchestrators.get(event.orchestratorId);
  if (existing === undefined || existing.archivedAt !== null) return unchanged(state);
  const startFailure = { error: event.error, failures: event.failures, at: now };
  return unchanged(withOrchestrator(state, bumped(existing, { startFailure }, now)));
}

/** Archived: orch no longer starts it again, and the board drops it. Its rows stay.
 * Any orchestrator can be archived, also one registered by hand. */
export function reduceOrchestratorArchived(
  state: DomainState,
  orchestratorId: string,
  now: number,
): ReduceResult {
  const existing = state.orchestrators.get(orchestratorId);
  if (existing === undefined || existing.archivedAt !== null) return unchanged(state);
  return unchanged(withOrchestrator(state, bumped(existing, { archivedAt: now }, now)));
}

/** Closed for good: archived, and marked closed, so nothing raises a wake for it or
 * pages Telegram about its terminal. Closing again changes nothing. */
export function reduceOrchestratorClosed(
  state: DomainState,
  orchestratorId: string,
  now: number,
): ReduceResult {
  const existing = state.orchestrators.get(orchestratorId);
  if (existing === undefined || existing.closedAt !== null) return unchanged(state);
  const archivedAt = existing.archivedAt ?? now;
  return unchanged(
    withOrchestrator(state, bumped(existing, { archivedAt, closedAt: now }, now)),
  );
}
