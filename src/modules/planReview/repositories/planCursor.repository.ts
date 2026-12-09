import { Repository } from "@/core/base/repository.base.ts";

export type PlanCursor = {
  readonly fileId: string;
  readonly offset: number;
};

type CursorRow = { readonly file_id: string; readonly byte_offset: number };

const SELECT = "SELECT file_id, byte_offset FROM plan_log_cursor WHERE path = ?";
const UPSERT = `INSERT INTO plan_log_cursor (path, file_id, byte_offset, updated_at) VALUES (?, ?, ?, ?)
ON CONFLICT(path) DO UPDATE SET file_id = excluded.file_id, byte_offset = excluded.byte_offset,
  updated_at = excluded.updated_at`;

/** Where orch stopped reading each plan event log: the file's identity and the byte
 * offset after the last whole line handled. */
export class PlanCursorRepository extends Repository {
  get(path: string): PlanCursor | null {
    const row = this.database.query<CursorRow>(SELECT, [path])[0];
    return row === undefined ? null : { fileId: row.file_id, offset: row.byte_offset };
  }

  set(path: string, cursor: PlanCursor): void {
    this.database.run(UPSERT, [
      path,
      cursor.fileId,
      cursor.offset,
      this.gateways.clock.nowMs(),
    ]);
  }
}
