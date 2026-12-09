import { DEFAULT_PERSON, OTHER_WORKSPACE_ID } from "@/core/schemas/config.schema.ts";
import { BOARD_VERSION } from "@/modules/board/constants/board.constants.ts";
import type {
  Board,
  BoardAgent,
  BoardLock,
  BoardOrchestrator,
  BoardPerson,
  BoardQueueEntry,
} from "@/modules/board/schemas/board.schema.ts";
import type { EventSource } from "@/modules/events/index.ts";
import { toSummary } from "@/modules/events/index.ts";
import { PERSON_ID } from "@/modules/journal/constants/journal.constants.ts";
import type {
  Agent,
  Lock,
  Orchestrator,
  QueueEvent,
  TerminalRest,
} from "@/modules/journal/index.ts";
import { byPriorityThenAge, isPersonActive } from "@/modules/journal/index.ts";
import { modelOf } from "@/modules/orchestrators/index.ts";

/** What the snapshot is made of: the projections as they are at `rev`. */
export type BoardInput = {
  readonly rev: number;
  readonly at: number;
  /** `person.name` from the config. */
  readonly personName: string;
  readonly orchestrators: readonly Orchestrator[];
  /** The configured workspaces; `other` is added by the board. */
  readonly workspaces: readonly { id: string; label: string; path: string }[];
  readonly rests: ReadonlyMap<string, TerminalRest>;
  readonly agents: readonly Agent[];
  readonly locks: readonly Lock[];
  readonly live: readonly QueueEvent[];
  readonly finished: readonly QueueEvent[];
  readonly sourceOf: (event: QueueEvent) => EventSource;
};

const IMAGE_BLOCK = "image";

/** The default name is a phrase, not a name: a UI shows "you" for it instead. */
function personOf(name: string): BoardPerson {
  return { id: PERSON_ID, name: name === DEFAULT_PERSON ? null : name };
}

function statusOf(
  orchestrator: Orchestrator,
  rest: TerminalRest | undefined,
): BoardOrchestrator["status"] {
  if (orchestrator.terminalId === null && orchestrator.startFailure !== null) {
    return "failed";
  }
  if (rest === undefined) return "unknown";
  return rest.state === "busy" ? "working" : "idle";
}

function summaryOf(
  counts: BoardOrchestrator["counts"],
  mostUrgent: BoardQueueEntry | undefined,
): string {
  const waiting =
    mostUrgent === undefined
      ? null
      : `${counts.waiting} waiting on you, first: P${mostUrgent.priority} ${mostUrgent.title}`;
  const agents =
    counts.agents === 0
      ? "no agents"
      : `${counts.agentsWorking} of ${counts.agents} agents working`;
  return [waiting, agents].filter((part) => part !== null).join("; ");
}

/** A snoozed event waits later, and a handed-back one waits on its agent or orchestrator:
 * neither counts as waiting on the person. */
function waitsOnPerson(event: QueueEvent): boolean {
  return event.state !== "snoozed" && event.state !== "handed_back";
}

function queueEntry(
  event: QueueEvent,
  source: EventSource,
  closed: ReadonlySet<string>,
): BoardQueueEntry {
  const holder = source.agent ?? `orchestrator ${source.orchestrator}`;
  return {
    ...toSummary(event, source),
    orchestratorId: event.orchestratorId,
    orchestratorClosed: closed.has(event.orchestratorId),
    agentId: event.agentId,
    agent: source.agent,
    line: event.line,
    pings: event.pings,
    snoozedUntil: event.snoozedUntil,
    staleRemoveAt: event.staleRemoveAt,
    images: event.blocks.filter((block) => block["type"] === IMAGE_BLOCK).length,
    heldBy: event.state === "handed_back" ? holder : null,
  };
}

/** The newest live event the orchestrator raised itself (no agent): the one place it
 * speaks to the person directly, which the header shows as "tagged you". */
function taggedBy(own: readonly QueueEvent[]): BoardOrchestrator["tagged"] {
  const newest = own
    .filter((event) => event.agentId === null)
    .toSorted((left, right) => right.createdAt - left.createdAt)[0];
  return newest === undefined
    ? null
    : { eventId: newest.id, title: newest.title, at: newest.createdAt };
}

function orchestratorEntry(
  orchestrator: Orchestrator,
  input: BoardInput,
  queue: readonly BoardQueueEntry[],
): BoardOrchestrator {
  const own = input.live.filter(
    (event) => event.orchestratorId === orchestrator.id && waitsOnPerson(event),
  );
  const agents = input.agents.filter((agent) => agent.orchestratorId === orchestrator.id);
  const rest =
    orchestrator.terminalId === null
      ? undefined
      : input.rests.get(orchestrator.terminalId);
  const counts = {
    waiting: own.length,
    p1: own.filter((event) => event.priority === 1).length,
    p2: own.filter((event) => event.priority === 2).length,
    p3: own.filter((event) => event.priority === 3).length,
    agents: agents.length,
    agentsWorking: agents.filter((agent) => agent.state === "working").length,
  };
  const first = own.toSorted(byPriorityThenAge)[0];
  const top = queue.find((entry) => entry.id === first?.id);
  return {
    id: orchestrator.id,
    name: orchestrator.name,
    terminalId: orchestrator.terminalId,
    status: statusOf(orchestrator, rest),
    error:
      orchestrator.terminalId === null
        ? (orchestrator.startFailure?.error ?? null)
        : null,
    summary: summaryOf(counts, top),
    workspace: orchestrator.managed?.workspace ?? null,
    spaceId: orchestrator.managed?.spaceId ?? null,
    model: modelOf(orchestrator.managed?.launch.flags ?? []),
    tagged: taggedBy(own),
    lastAt: Math.max(
      orchestrator.updatedAt,
      rest?.changedAt ?? 0,
      ...agents.map((agent) => agent.stateSince),
      ...own.map((event) => event.updatedAt),
    ),
    counts,
  };
}

function boardLocks(locks: readonly Lock[], agents: readonly Agent[]): BoardLock[] {
  const nameOf = new Map(agents.map((agent) => [agent.id, agent.name]));
  return locks.map((lock) => ({
    orchestratorId: lock.orchestratorId,
    name: lock.name,
    holder:
      lock.holder === null
        ? null
        : {
            agentId: lock.holder.agentId,
            agent: nameOf.get(lock.holder.agentId) ?? lock.holder.agentName,
            reason: lock.holder.reason,
            since: lock.holder.since,
            expiresAt: lock.holder.expiresAt,
          },
    queue: lock.queue.map((waiter) => ({
      agentId: waiter.agentId,
      agent: nameOf.get(waiter.agentId) ?? waiter.agentName,
      reason: waiter.reason,
      since: waiter.since,
    })),
  }));
}

function agentLocks(agent: Agent, locks: readonly Lock[]): BoardAgent["locks"] {
  return locks.flatMap((lock): BoardAgent["locks"] => {
    if (lock.holder?.agentId === agent.id) return [{ name: lock.name, role: "holds" }];
    const queued = lock.queue.some((waiter) => waiter.agentId === agent.id);
    return queued ? [{ name: lock.name, role: "queued" }] : [];
  });
}

function isArchived(orchestrator: Orchestrator): boolean {
  return orchestrator.archivedAt !== null;
}

/** The first screen of the UI as one value: who runs, what waits on the person, which agents
 * exist, and what ended lately. Pure: the same projections give the same board, so the
 * writer can skip a write when nothing a reader sees has changed. */
export function buildBoard(input: BoardInput): Board {
  const closed = new Set(
    input.orchestrators
      .filter((orchestrator) => orchestrator.closedAt !== null)
      .map((orchestrator) => orchestrator.id),
  );
  const queue = input.live
    .toSorted(byPriorityThenAge)
    .map((event) => queueEntry(event, input.sourceOf(event), closed));
  const nameOf = new Map(input.orchestrators.map((o) => [o.id, o.name]));
  const shown = input.orchestrators.filter((o) => !isArchived(o));
  return {
    v: BOARD_VERSION,
    rev: input.rev,
    at: input.at,
    writtenAt: input.at,
    person: personOf(input.personName),
    orchestrators: shown.map((o) => orchestratorEntry(o, input, queue)),
    workspaces: [
      ...input.workspaces,
      { id: OTHER_WORKSPACE_ID, label: OTHER_WORKSPACE_ID, path: null },
    ],
    queue,
    agents: input.agents.map((agent) => ({
      id: agent.id,
      name: agent.name,
      orchestratorId: agent.orchestratorId,
      orchestrator: nameOf.get(agent.orchestratorId) ?? agent.orchestratorId,
      terminalId: agent.terminalId,
      spaceId: agent.start?.spaceId ?? null,
      state: agent.state,
      since: agent.stateSince,
      deadlineAt: agent.deadlineAt,
      line: agent.line,
      waiting: input.live.filter(
        (event) => event.agentId === agent.id && waitsOnPerson(event),
      ).length,
      personActive: isPersonActive(agent, input.at),
      personActiveUntil: agent.personActiveUntil,
      locks: agentLocks(
        agent,
        input.locks.filter((lock) => lock.orchestratorId === agent.orchestratorId),
      ),
    })),
    locks: boardLocks(input.locks, input.agents),
    activity: input.finished.map((event) => {
      const summary = toSummary(event, input.sourceOf(event));
      return {
        id: event.id,
        kind: event.kind,
        title: event.title,
        from: summary.from,
        orchestratorId: event.orchestratorId,
        state: event.state,
        at: event.updatedAt,
      };
    }),
  };
}
