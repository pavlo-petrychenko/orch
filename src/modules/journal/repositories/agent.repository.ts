import { Repository } from "@/core/base/repository.base.ts";
import { JsonValueSchema } from "@/core/schemas/json.schema.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { SqlParameter } from "@/gateways/sqlite/sqlite.typedefs.ts";
import type {
  Agent,
  AgentStart,
  AgentState,
} from "@/modules/journal/entities/agent.entity.ts";
import {
  type AgentSpawn,
  AgentStateSchema,
  ArgvColumnSchema,
  LaunchColumnSchema,
  DeclarationColumnSchema,
  EndedWithColumnSchema,
  ExpectationColumnSchema,
} from "@/modules/journal/schemas/domainEvent.schema.ts";

type AgentRow = {
  readonly id: string;
  readonly orch_id: string;
  readonly name: string;
  readonly terminal_id: string | null;
  readonly session_id: string | null;
  readonly transcript_path: string | null;
  readonly state: string;
  readonly state_since: number;
  readonly deadline_at: number | null;
  readonly line: string | null;
  readonly declaration: string | null;
  readonly stop_blocked: number;
  readonly expect: string | null;
  readonly running_subagents: number;
  readonly pending_tool: string | null;
  readonly held_by: string | null;
  readonly person_active_until: number | null;
  readonly version: number;
  readonly created_at: number;
  readonly closed_at: number | null;
  readonly repo: string | null;
  readonly worktree: string | null;
  readonly branch: string | null;
  readonly base: string | null;
  readonly services: string | null;
  readonly brief_path: string | null;
  readonly space_id: string | null;
  readonly launch: string | null;
  readonly argv: string | null;
  readonly archive_path: string | null;
  readonly person_prompt_at: number | null;
  readonly person_prompt_text: string | null;
  readonly ended_with: string | null;
};

const COLUMNS = `id, orch_id, name, terminal_id, session_id, transcript_path, state, state_since,
  deadline_at, line, declaration, stop_blocked, expect, running_subagents, pending_tool, held_by,
  person_active_until, version, created_at, closed_at, repo, worktree, branch, base, services,
  brief_path, space_id, launch, argv, archive_path, person_prompt_at, person_prompt_text, ended_with`;

const UPSERT = `INSERT INTO agents (${COLUMNS}, origin)
VALUES (${Array.from({ length: 34 }, () => "?").join(", ")})
ON CONFLICT(id) DO UPDATE SET name = excluded.name, terminal_id = excluded.terminal_id, space_id = excluded.space_id,
  launch = excluded.launch, argv = excluded.argv, archive_path = excluded.archive_path,
  session_id = excluded.session_id, transcript_path = excluded.transcript_path,
  state = excluded.state, state_since = excluded.state_since, deadline_at = excluded.deadline_at,
  line = excluded.line, declaration = excluded.declaration, stop_blocked = excluded.stop_blocked,
  expect = excluded.expect, running_subagents = excluded.running_subagents,
  pending_tool = excluded.pending_tool, held_by = excluded.held_by,
  person_active_until = excluded.person_active_until,
  person_prompt_at = excluded.person_prompt_at, person_prompt_text = excluded.person_prompt_text,
  ended_with = excluded.ended_with, version = excluded.version,
  closed_at = excluded.closed_at`;

/** A JSON column written by `save`; anything unreadable is treated as absent. */
function jsonColumn(text: string | null): JsonValue {
  if (text === null) return null;
  try {
    return JsonValueSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

function toSpawn(row: AgentRow): AgentSpawn | null {
  const { repo, worktree, branch, base, brief_path: briefPath } = row;
  if (repo === null || worktree === null || branch === null || briefPath === null) {
    return null;
  }
  return {
    repo,
    worktree,
    branch,
    base: base ?? "",
    services: row.services ?? "",
    briefPath,
  };
}

function toStart(row: AgentRow): AgentStart | null {
  const launch = LaunchColumnSchema.parse(jsonColumn(row.launch));
  const argv = ArgvColumnSchema.parse(jsonColumn(row.argv));
  if (launch === null || argv === null || row.space_id === null) return null;
  return { spaceId: row.space_id, launch, argv };
}

function jsonText(value: JsonValue): string | null {
  return value === null ? null : JSON.stringify(value);
}

function toAgent(row: AgentRow): Agent {
  const state: AgentState = AgentStateSchema.catch("lost").parse(row.state);
  return {
    id: row.id,
    orchestratorId: row.orch_id,
    name: row.name,
    terminalId: row.terminal_id ?? "",
    sessionId: row.session_id,
    transcriptPath: row.transcript_path,
    state,
    stateSince: row.state_since,
    deadlineAt: row.deadline_at,
    line: row.line ?? "",
    declaration: DeclarationColumnSchema.parse(jsonColumn(row.declaration)),
    stopBlocked: row.stop_blocked === 1,
    expectation: ExpectationColumnSchema.parse(jsonColumn(row.expect)),
    runningSubagents: row.running_subagents,
    alertedTool: row.pending_tool,
    heldBy: row.held_by,
    personActiveUntil: row.person_active_until,
    personPrompt:
      row.person_prompt_at === null
        ? null
        : { at: row.person_prompt_at, text: row.person_prompt_text ?? "" },
    endedWith: EndedWithColumnSchema.parse(row.ended_with),
    version: row.version,
    createdAt: row.created_at,
    releasedAt: row.closed_at,
    spawn: toSpawn(row),
    start: toStart(row),
    archivePath: row.archive_path,
  };
}

/** The `agents` projection: reads for everyone, and the upsert the journal uses. A
 * released agent keeps its row, with `closed_at` set, so its terminal and its name can
 * be taken again: both are unique among the live agents only. */
export class AgentRepository extends Repository {
  byId(id: string): Agent | null {
    return this.one(`SELECT ${COLUMNS} FROM agents WHERE id = ?`, [id]);
  }

  /** The agent that currently owns a terminal: not released. */
  byTerminal(terminalId: string): Agent | null {
    return this.one(
      `SELECT ${COLUMNS} FROM agents WHERE terminal_id = ? AND closed_at IS NULL`,
      [terminalId],
    );
  }

  /** The live agent of the orchestrator with this name. A released or closed agent
   * keeps its name in its row, but the name belongs to the live one. */
  byName(orchestratorId: string, name: string): Agent | null {
    return this.one(
      `SELECT ${COLUMNS} FROM agents WHERE orch_id = ? AND name = ? AND closed_at IS NULL`,
      [orchestratorId, name],
    );
  }

  /** The most recent released or closed agent of the orchestrator with this name: for
   * telling a caller that the name once existed, never for acting on. */
  finalByName(orchestratorId: string, name: string): Agent | null {
    return this.one(
      `SELECT ${COLUMNS} FROM agents WHERE orch_id = ? AND name = ? AND closed_at IS NOT NULL
       ORDER BY closed_at DESC, created_at DESC, id DESC LIMIT 1`,
      [orchestratorId, name],
    );
  }

  /** The released or closed agents of the orchestrator that sat on this terminal, in the
   * order they left it. */
  finalOnTerminal(orchestratorId: string, terminalId: string): readonly Agent[] {
    return this.many(
      `SELECT ${COLUMNS} FROM agents WHERE orch_id = ? AND terminal_id = ? AND closed_at IS NOT NULL
       ORDER BY closed_at, created_at, id`,
      [orchestratorId, terminalId],
    );
  }

  /** Every agent that is not released, oldest first. */
  live(): readonly Agent[] {
    return this.many(
      `SELECT ${COLUMNS} FROM agents WHERE closed_at IS NULL ORDER BY created_at, id`,
      [],
    );
  }

  all(): readonly Agent[] {
    return this.many(`SELECT ${COLUMNS} FROM agents ORDER BY created_at, id`, []);
  }

  save(agent: Agent): void {
    this.database.run(UPSERT, [
      agent.id,
      agent.orchestratorId,
      agent.name,
      agent.terminalId === "" ? null : agent.terminalId,
      agent.sessionId,
      agent.transcriptPath,
      agent.state,
      agent.stateSince,
      agent.deadlineAt,
      agent.line,
      agent.declaration === null ? null : JSON.stringify(agent.declaration),
      agent.stopBlocked ? 1 : 0,
      agent.expectation === null ? null : JSON.stringify(agent.expectation),
      agent.runningSubagents,
      agent.alertedTool,
      agent.heldBy,
      agent.personActiveUntil,
      agent.version,
      agent.createdAt,
      agent.releasedAt,
      agent.spawn?.repo ?? null,
      agent.spawn?.worktree ?? null,
      agent.spawn?.branch ?? null,
      agent.spawn?.base ?? null,
      agent.spawn?.services ?? null,
      agent.spawn?.briefPath ?? null,
      agent.start?.spaceId ?? null,
      jsonText(agent.start?.launch ?? null),
      jsonText(agent.start?.argv ?? null),
      agent.archivePath,
      agent.personPrompt?.at ?? null,
      agent.personPrompt?.text ?? null,
      agent.endedWith,
      agent.spawn === null ? "adopted" : "spawned",
    ]);
  }

  private one(sql: string, params: readonly SqlParameter[]): Agent | null {
    const row = this.database.query<AgentRow>(sql, params)[0];
    return row === undefined ? null : toAgent(row);
  }

  private many(sql: string, params: readonly SqlParameter[]): readonly Agent[] {
    return this.database.query<AgentRow>(sql, params).map(toAgent);
  }
}
