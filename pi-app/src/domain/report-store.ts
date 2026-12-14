import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { Language } from '../shared/types.js';
import type { NightRow, ReportFacts, ReportWriting, SleepReport } from '../shared/night.js';
import { changedNights, reportInputHash, validateWriting } from './sleep-report.js';
import { atOffset } from './night.js';

export const reportSchema = `
CREATE TABLE IF NOT EXISTS sleep_reports (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, language TEXT NOT NULL,
  night_ids TEXT NOT NULL, facts TEXT NOT NULL, writing TEXT, model TEXT,
  status TEXT NOT NULL, input_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS planned_actions (
  night TEXT PRIMARY KEY, id TEXT UNIQUE NOT NULL, action TEXT NOT NULL, checkin TEXT
);
CREATE TABLE IF NOT EXISTS hidden_nights (night TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS night_messages (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL, data TEXT NOT NULL
);`;
function localTimestamp(date: Date) {
  const offset = -date.getTimezoneOffset(),
    pad = (n: number) => String(n).padStart(2, '0');
  const zone = (offset >= 0 ? '+' : '-') + pad(Math.trunc(Math.abs(offset) / 60)) + ':' + pad(Math.abs(offset) % 60);
  return atOffset(date.getTime(), zone);
}
function decode(row: Record<string, unknown>): SleepReport {
  return {
    id: String(row.id),
    createdAt: String(row.created_at),
    language: row.language as Language,
    nightIds: JSON.parse(String(row.night_ids)),
    facts: JSON.parse(String(row.facts)),
    writing: row.writing ? JSON.parse(String(row.writing)) : undefined,
    model: row.model ? String(row.model) : undefined,
    status: row.status as SleepReport['status'],
    inputHash: String(row.input_hash),
  };
}
export class ReportStore {
  constructor(
    private readonly db: DatabaseSync,
    private readonly writable: () => void
  ) {}
  get(id: string) {
    const row = this.db.prepare('SELECT * FROM sleep_reports WHERE id=?').get(id);
    if (!row) throw new Error('REPORT_NOT_FOUND');
    return decode(row);
  }
  list(current: NightRow[]) {
    return this.db
      .prepare('SELECT * FROM sleep_reports ORDER BY rowid DESC')
      .all()
      .map(row => {
        const report = decode(row);
        return { ...report, changed: changedNights(report.facts, current) };
      });
  }
  save(facts: ReportFacts, writing?: ReportWriting, model?: string, retryId?: string) {
    this.writable();
    if (writing && validateWriting(writing, facts).length) throw new Error('INVALID_WRITING');
    const id = retryId ?? randomUUID();
    const status = writing ? 'complete' : model ? 'failed' : 'local';
    const created = localTimestamp(new Date());
    if (retryId) {
      const previous = this.get(id);
      if (previous.status === 'complete' || previous.inputHash !== reportInputHash(facts.nights))
        throw new Error('REPORT_CHANGED');
      this.db
        .prepare('UPDATE sleep_reports SET created_at=?,writing=?,model=?,status=? WHERE id=?')
        .run(created, writing ? JSON.stringify(writing) : null, writing ? (model ?? null) : null, status, id);
    } else
      this.db
        .prepare(
          'INSERT INTO sleep_reports (id,created_at,language,night_ids,facts,writing,model,status,input_hash) VALUES (?,?,?,?,?,?,?,?,?)'
        )
        .run(
          id,
          created,
          facts.language,
          JSON.stringify(facts.nights.map(n => n.id)),
          JSON.stringify(facts),
          writing ? JSON.stringify(writing) : null,
          writing ? (model ?? null) : null,
          status,
          reportInputHash(facts.nights)
        );
    return this.get(id);
  }
  delete(id: string) {
    this.writable();
    this.db.prepare('DELETE FROM night_messages WHERE owner=?').run(id);
    this.db.prepare('DELETE FROM sleep_reports WHERE id=?').run(id);
  }
}
