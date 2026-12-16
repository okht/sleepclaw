import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { localDate } from './night.js';

export const databaseName = 'sleepclaw.sqlite';
const backupDir = (home: string) => join(home, 'backups');
const backupFiles = (home: string) =>
  existsSync(backupDir(home))
    ? readdirSync(backupDir(home))
        .filter(file => /^\d{4}-\d{2}-\d{2}\.sqlite$/.test(file))
        .sort()
        .reverse()
    : [];

/** Reject foreign, damaged and newer databases before doing any migration or changing journal mode. */
export function checkDatabase(path: string) {
  if (!existsSync(path)) return;
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const v = Number(db.prepare('PRAGMA user_version').get()?.user_version);
    if (v > 3 || db.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok') throw new Error('DATA_BROKEN');
    const required: Record<string, string> = { investigations: 'id', facts: 'id,owner,topic' };
    if (v >= 2)
      Object.assign(required, {
        sleep_episodes: 'id,investigation_id',
        reports: 'id,investigation_id',
        imports: 'id',
        feedback: 'id,report_id',
        health_records: 'id,type,source,start,end',
      });
    if (v >= 3) Object.assign(required, { night_messages: 'id,owner' });
    for (const [table, columns] of Object.entries(required)) {
      db.prepare(`SELECT ${columns},data FROM ${table} LIMIT 0`);
      // Validate lightweight rows and sleep records. Vital samples are read on demand.
      const prefix = table === 'health_records' ? "type='sleep' AND " : '';
      if (
        db
          .prepare(
            `SELECT 1 FROM ${table} WHERE ${prefix}(data IS NULL OR NOT json_valid(data) OR json_type(data)<>'object') LIMIT 1`
          )
          .get()
      )
        throw new Error('DATA_BROKEN');
    }
    if (v >= 2) db.prepare('SELECT record_id,import_id FROM import_records LIMIT 1').get();
    if (v >= 3) {
      db.prepare('SELECT night FROM hidden_nights LIMIT 0');
      if (
        db
          .prepare(
            `SELECT id,created_at,language,model,status,input_hash FROM sleep_reports WHERE
        NOT json_valid(facts) OR NOT json_valid(night_ids) OR json_type(night_ids)<>'array'
        OR json_type(facts,'$.nights') IS NOT 'array' OR json_array_length(facts,'$.nights')=0
        OR (writing IS NOT NULL AND NOT json_valid(writing)) LIMIT 1`
          )
          .get()
      )
        throw new Error('DATA_BROKEN');
    }
  } finally {
    db.close();
  }
}
export function dailyBackup(home: string, db: DatabaseSync, now = new Date()) {
  mkdirSync(backupDir(home), { recursive: true });
  const dest = join(backupDir(home), localDate(now) + '.sqlite');
  if (!existsSync(dest)) {
    const tmp = dest + '.' + randomUUID() + '.tmp';
    try {
      db.prepare('VACUUM INTO ?').run(tmp);
      renameSync(tmp, dest);
    } finally {
      rmSync(tmp, { force: true });
    }
  }
  for (const file of backupFiles(home).slice(7)) rmSync(join(backupDir(home), file));
}
export function latestBackup(home: string) {
  for (const file of backupFiles(home)) {
    const path = join(backupDir(home), file);
    try {
      checkDatabase(path);
      return { path, backupAt: statSync(path).mtime.toISOString() };
    } catch {
      /* Prefer an older readable backup over a corrupt one. */
    }
  }
}
/** Invoked only from the recovery screen with all DB handles closed. Stage the copy first. */
function replaceDatabase(home: string, source?: string) {
  const path = join(home, databaseName);
  const archive = join(home, 'recovery', new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID());
  mkdirSync(archive, { recursive: true });
  const staged = join(archive, 'restored.tmp');
  if (source) {
    copyFileSync(source, staged);
    checkDatabase(staged);
  }
  const moved: string[] = [];
  try {
    for (const suffix of ['', '-wal', '-shm', '-journal'])
      if (existsSync(path + suffix)) {
        renameSync(path + suffix, join(archive, databaseName + suffix));
        moved.push(suffix);
      }
    if (source) renameSync(staged, path);
  } catch (error) {
    for (const suffix of moved.reverse()) renameSync(join(archive, databaseName + suffix), path + suffix);
    throw error;
  }
}
export function restoreBackup(home: string) {
  const backup = latestBackup(home);
  if (!backup) throw new Error('NO_BACKUP');
  replaceDatabase(home, backup.path);
}
export function resetData(home: string) {
  replaceDatabase(home);
}
