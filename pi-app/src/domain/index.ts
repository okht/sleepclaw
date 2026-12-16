import { checkDatabase, dailyBackup } from './backup.js';
import { reportsForEpisode } from '../shared/episode.js';
import { reportInputHash } from './sleep-report.js';
import { ReportStore, reportSchema } from './report-store.js';
import { candidateNight, candidateScope, clockOf, duration, matchingSources, bestCandidate, investigationNight, nightDate, nightLabel, parseFeeling, validNight } from './night.js';
import { libraryCandidates, libraryRows, rowForNight } from './night-library.js';
import type { Interval, PlannedAction, Checkin } from '../shared/night.js';
import type { SleepCandidate, ChatMessage } from '../shared/types.js';
import { canAskNight, nextNightQuestion, nightQuestions, profileFields } from './questions.js';
import { nightSummary, tonightAction } from './report.js';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { analyzeRecords, identifyCandidates, importAppleHealth } from '../health/index.js';
import type { Analysis, DomainSnapshot, Fact, FactInput, FactValue, Feedback, HealthRecord, ImportSummary, Investigation, InvestigationPlan, InvestigationPlanInput, Language, Question, Report, SleepScope } from '../shared/types.js';
import { collectionProgress, questionDefinitions } from './questions.js';
import { buildTimeline, renderReport, reportContent } from './report.js';
import { validateFactUncertainty, validateInvestigationPlan } from './investigation.js';
import { canonicalFactTopic, normalizeFactInput } from '../shared/fact-contract.js';
import { selectSleepEpisode, type SleepEpisode, type SleepTarget } from './sleep-episodes.js';

type Row = Record<string, unknown>;
type RecordQuery = { start?: string; end?: string; source?: string; type?: HealthRecord['type'] };
const MAX_QUERY_RECORDS = 50_000;
const iso = () => new Date().toISOString();
const parse = <T>(row: Row | undefined): T | undefined => row ? JSON.parse(String(row.data)) as T : undefined;
const factTime = (fact: Fact) => Number.isFinite(Date.parse(fact.updatedAt)) ? Date.parse(fact.updatedAt) : 0;
function newerFact(a: Fact, b: Fact): number {
  return factTime(a) - factTime(b) || a.revision - b.revision
    || Number(a.topic === canonicalFactTopic(a.topic, a.scope)) - Number(b.topic === canonicalFactTopic(b.topic, b.scope))
    || a.id.localeCompare(b.id);
}
function projectFacts(facts: Fact[]): Fact[] {
  const winners = new Map<string, Fact>();
  for (const fact of facts) {
    const key = `${fact.scope}:${canonicalFactTopic(fact.topic, fact.scope)}`;
    const previous = winners.get(key);
    if (!previous || newerFact(fact, previous) > 0) winners.set(key, fact);
  }
  return [...winners.values()].map(fact => ({ ...fact, ...normalizeFactInput(fact) }));
}

export class SleepStore {
  readonly home: string;
  private readonly db: DatabaseSync;
  private importing = false;
  private pendingExports = new Map<string, Report>();
  private pendingDeletedReports = new Set<string>();

  readonly sleepReports: ReportStore;
  constructor(home: string, private desktop = false) {
    this.home = resolve(home);
    mkdirSync(this.home, { recursive: true });
    try { checkDatabase(join(this.home,'sleepclaw.sqlite')); }
    catch (error) {
      if (error instanceof Error && /locked|busy|permission|access|unable to open|disk I\/O/i.test(error.message)) throw error;
      throw new Error('DATA_BROKEN');
    }
    if (!desktop) mkdirSync(join(this.home, 'reports'), { recursive: true });
    this.db = new DatabaseSync(join(this.home, 'sleepclaw.sqlite'));
    this.sleepReports = new ReportStore(this.db, () => this.writable());
    try {
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS investigations (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS migrations (id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS sleep_episodes (id TEXT PRIMARY KEY, investigation_id TEXT NOT NULL, data TEXT NOT NULL, FOREIGN KEY(investigation_id) REFERENCES investigations(id) ON DELETE CASCADE);
      CREATE INDEX IF NOT EXISTS sleep_episode_investigation_idx ON sleep_episodes(investigation_id);
      CREATE TABLE IF NOT EXISTS facts (id TEXT PRIMARY KEY, owner TEXT NOT NULL, topic TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(owner, topic));
      CREATE TABLE IF NOT EXISTS imports (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS health_records (id TEXT PRIMARY KEY, type TEXT NOT NULL, source TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS health_time_idx ON health_records(start, end);
      CREATE INDEX IF NOT EXISTS sleep_start_idx ON health_records(start) WHERE type='sleep';
      CREATE TABLE IF NOT EXISTS import_records (import_id TEXT NOT NULL, record_id TEXT NOT NULL, PRIMARY KEY(import_id, record_id), FOREIGN KEY(import_id) REFERENCES imports(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED, FOREIGN KEY(record_id) REFERENCES health_records(id));
      CREATE INDEX IF NOT EXISTS import_record_reverse_idx ON import_records(record_id);
      CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, investigation_id TEXT NOT NULL, data TEXT NOT NULL, FOREIGN KEY(investigation_id) REFERENCES investigations(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, report_id TEXT NOT NULL, data TEXT NOT NULL, FOREIGN KEY(report_id) REFERENCES reports(id) ON DELETE CASCADE);
      ${reportSchema}
      PRAGMA user_version=3;`);
    // Legacy facts remain owned by the investigation ID, which becomes its first
    // episode ID. Historical attribution cannot be recovered from v1 data alone.
    this.transaction(() => {
      for (const investigation of this.rows<Investigation>('investigations')) if (!investigation.sleepEpisodeId) {
        investigation.sleepEpisodeId = investigation.id;
        this.saveEpisode({ id: investigation.id, investigationId: investigation.id, scope: investigation.scope, start: investigation.start, end: investigation.end });
        this.saveInvestigation(investigation);
      }
    });
    // Keep legacy rows intact. Current facts are a deterministic projection; old
    // reports affected by this new interpretation must be regenerated explicitly.
    if (!this.db.prepare('SELECT id FROM migrations WHERE id=?').get('fact-contract-v1')) this.transaction(() => {
      const changed = this.db.prepare('SELECT data FROM facts').all().map(row => parse<Fact>(row)!).filter(fact => JSON.stringify(normalizeFactInput(fact)) !== JSON.stringify(fact));
      const investigations = this.rows<Investigation>('investigations');
      const affected = new Set(changed.some(fact => fact.scope === 'profile') ? investigations.map(item => item.id) : changed.map(fact => fact.investigationId).filter((id): id is string => Boolean(id)));
      for (const id of affected) if (investigations.some(item => item.id === id)) {
        this.invalidate(id);
        const investigation = this.getInvestigation(id);
        const facts = this.factsFor(id);
        const definitions = questionDefinitions(investigation.language);
        for (const field of ['pendingQuestion', 'pausedQuestion'] as const) {
          const question = investigation[field];
          if (!question) continue;
          const canonical = canonicalFactTopic(question.topic, question.scope);
          const fixed = definitions.find(item => item.topic === canonical && item.scope === question.scope);
          if (fixed?.text === question.text && fixed.reason === question.reason && facts.some(fact => fact.topic === canonical && fact.scope === question.scope)) delete investigation[field];
        }
        this.saveInvestigation(investigation);
      }
      this.db.prepare('INSERT INTO migrations (id) VALUES (?)').run('fact-contract-v1');
    });
    if (desktop) this.backup();
    } catch (error) { this.db.close(); throw error; }
  }

  private backup() {
    try { dailyBackup(this.home,this.db); }
    catch { /* A read-only backup destination must not prevent reading a healthy library. */ }
  }

  private cachedDesktop?: {key: string; state: DomainSnapshot};
  private cachedCandidates?: { language: Language; dataVersion: number; items: SleepCandidate[] };
  private healthCache = new Map<string,HealthRecord[]>();
  private clearLibraryCache() {
    this.cachedDesktop = undefined;
    this.cachedCandidates = undefined;
    this.healthCache.clear();
  }
  private candidateList(language: Language): SleepCandidate[] {
    const dataVersion = Number(this.db.prepare('PRAGMA data_version').get()?.data_version);
    if (this.cachedCandidates?.language === language && this.cachedCandidates.dataVersion === dataVersion) return this.cachedCandidates.items;
    this.clearLibraryCache();
    const sleep: HealthRecord[] = [];
    for (const r of this.db.prepare("SELECT data FROM health_records WHERE type='sleep' ORDER BY start").iterate()) sleep.push(parse<HealthRecord>(r)!);
    const items = libraryCandidates(sleep,language);
    this.cachedCandidates = { dataVersion, language, items };
    return items;
  }
  private samples = (range: Interval, source: string): HealthRecord[] => {
    const key = JSON.stringify([range.start,range.end,source]);
    const cached = this.healthCache.get(key);
    if (cached) return cached;
    // Range index keeps years of vitals out of memory. Include samples on both boundaries.
    const records = this.db.prepare(`SELECT data FROM health_records WHERE start>=? AND start<=? AND source=? AND end>=?
      ORDER BY start,id LIMIT 50000`).all(new Date(Date.parse(range.start)-86_400_000).toISOString(), new Date(range.end).toISOString(),
      source, new Date(range.start).toISOString()).map(r => parse<HealthRecord>(r)!);
    if (this.healthCache.size >= 400) this.healthCache.delete(this.healthCache.keys().next().value!);
    this.healthCache.set(key,records);
    return records;
  };

  desktopSnapshot(activeId: string | undefined, language: Language, selected: string[] = []): DomainSnapshot {
    // A cancelled import must never expose its uncommitted rows to the renderer.
    if (this.importing && this.cachedDesktop) return this.cachedDesktop.state;
    const candidates = this.candidateList(language);
    const key = JSON.stringify([activeId,language,this.db.prepare('SELECT total_changes() AS n').get()?.n]);
    if (!selected.length && this.cachedDesktop?.key === key) return this.cachedDesktop.state;
    const state = this.snapshot(activeId,candidates);
    const hidden = new Set(this.db.prepare('SELECT night FROM hidden_nights').all().map(r => String(r.night)));
    state.candidates = state.candidates.filter(c => !hidden.has(candidateNight(c)));
    // Do not query every heart-rate sample in a multi-year archive while showing the calendar.
    const includeVitals = new Set(selected);
    for (const ids of this.db.prepare('SELECT night_ids FROM sleep_reports').all()) {
      for (const id of JSON.parse(String(ids.night_ids)) as string[]) includeVitals.add(id);
    }
    state.plannedActions = this.db.prepare('SELECT * FROM planned_actions ORDER BY night DESC').all().map(r => ({
      id:String(r.id),night:String(r.night),action:String(r.action),checkin:r.checkin as Checkin | undefined
    }));
    state.past = libraryRows(state,language,id => this.factsFor(id),this.samples,includeVitals);
    state.sleepReports = this.sleepReports.list(state.past.map(n => n.row));
    if (state.active && !state.active.night) {
      // A legacy questionnaire remains available to the CLI. Desktop resumes using the
      // current question set without showing questions owned by a different episode.
      delete state.question;
    }
    if (state.active?.night) {
      delete state.collectionProgress;
      delete state.canResume;
    }
    if (!selected.length && !this.importing) this.cachedDesktop = {key,state};
    return state;
  }
  resumeDesktop(id:string,language:Language) {
    const i=this.getInvestigation(id);
    if (i.night) return this.setLanguage(id,language);
    return this.transaction(()=>{
      const matching=reportsForEpisode(this.rows<Report>('reports'),i);
      const candidate=this.candidateList(language).find(c=>c.source===i.source &&
        Date.parse(c.start)===Date.parse(i.start ?? '') && Date.parse(c.end)===Date.parse(i.end ?? ''));
      i.night=candidate ? candidateNight(candidate) : investigationNight(i);
      i.language=language;
      i.step=matching.length?'result':(i.start?'questions':'record');
      i.answered=[];
      delete i.pendingQuestion;
      delete i.pausedQuestion;
      this.saveInvestigation(i);
      if (i.step==='questions') {
        i.status='collecting';
        this.saveInvestigation(i);
        this.nextQuestion(id);
      }
      return this.getInvestigation(id);
    });
  }
  startNight({ night, feeling, text, language = 'zh' }: { night: string; feeling?: string; text?: string; language?: Language }) {
    this.writable();
    const goal = (text || feeling || '').trim();
    if (!validNight(night) || !goal || goal.length > 10000 || (feeling && !parseFeeling(feeling))) throw new Error('INVALID_NIGHT');
    return this.transaction(() => {
      const old = this.rows<Investigation>('investigations').find(i => i.night === night && i.scope === 'main');
      const id = old?.id ?? randomUUID();
      const i: Investigation = old ?? { id, sleepEpisodeId:id, scope:'main', night, goal, createdAt:iso(), language,
        answered:[], status:'collecting', revision:1 };
      Object.assign(i,{ goal, language, step:'record' });
      delete i.aiFailure;
      this.saveInvestigation(i);
      if (!old) this.saveEpisode({ id, investigationId:id, scope:i.scope });
      this.db.prepare('DELETE FROM hidden_nights WHERE night=?').run(night);
      this.setFact(id,{ topic:'recovery', scope:'sleep', value:goal });
      return this.getInvestigation(id);
    });
  }
  /** Select a saved source or a recalled interval. A recalled clock range is never measured sleep. */
  chooseNight(activeId: string | undefined, language: Language, p: { candidateId?: string; range?: Interval; source?: string }) {
    this.writable();
    const candidates = this.candidateList(language);
    const c = candidates.find(c => c.id === p.candidateId);
    if ((p.candidateId && !c) || (c && p.range) || (p.source && !p.range)) throw new Error('INVALID_TARGET');
    const range = p.range && p.source ? matchingSources(p.range,candidates).get(p.source) : p.range;
    if (p.range && (!range || !(duration(range) > 0) || duration(range) > 1440)) throw new Error('INVALID_TARGET');
    const selection = c ?? (p.source && range ? {...range,source:p.source} : undefined);
    const recalled = range && !selection;
    return this.transaction(() => {
      let i = activeId ? this.getInvestigation(activeId) : undefined;
      const scope = c?.row?.scope ?? (range ? candidateScope(range) : i?.scope ?? 'main');
      const night = c ? candidateNight(c) : range ? nightDate(range,scope) + (scope === 'nap' ? '@' + clockOf(range.start) : '') : i?.night;
      if (!night) throw new Error('INVALID_NIGHT');
      const existing = this.rows<Investigation>('investigations').find(inv => inv.night === night);
      if (!i || (i.night !== night && (existing || i.step === 'result'))) {
        if (existing) i = existing;
        else {
          const id = randomUUID();
          i = { id, night, sleepEpisodeId:id, scope, goal:nightLabel(night,language), language, createdAt:iso(), revision:1, status:'collecting', answered:[] };
          this.saveEpisodeAfterInvestigation(i);
        }
      }
      const changed = i.night !== night || i.source !== selection?.source || i.start !== selection?.start || i.end !== selection?.end || !!recalled;
      const savedRecovery = this.factsFor(i.id).find(f => f.topic === 'recovery' && f.scope === 'sleep');
      if (i.night !== night && (i.answered?.length || i.start)) {
        i.sleepEpisodeId = randomUUID();
        i.answered = [];
      }
      Object.assign(i,{ night, language, scope, step:'questions', status:'collecting', start:selection?.start, end:selection?.end, source:selection?.source,
        omittedCandidate: !selection ? bestCandidate(candidates,night)?.id : undefined });
      delete i.pendingQuestion; delete i.pausedQuestion; delete i.aiFailure;
      this.saveEpisodeAfterInvestigation(i);
      if (savedRecovery && savedRecovery.sleepEpisodeId !== i.sleepEpisodeId)
        this.setFact(i.id,{ topic:'recovery', scope:'sleep', value:savedRecovery.value });
      const manual = this.factsFor(i.id).find(f => f.topic === 'recalled_range');
      if (recalled && range) this.setFact(i.id,{ topic:'recalled_range',scope:'sleep',value:clockOf(range.start) + ' – ' + clockOf(range.end) });
      else if (manual) this.db.prepare('DELETE FROM facts WHERE id=?').run(manual.id);
      if (changed || manual) this.invalidate(i.id);
      this.db.prepare('DELETE FROM hidden_nights WHERE night=?').run(night);
      this.nextQuestion(i.id);
      return this.getInvestigation(i.id);
    });
  }
  private saveEpisodeAfterInvestigation(i: Investigation) {
    this.saveInvestigation(i);
    this.saveEpisode({ id:i.sleepEpisodeId ?? i.id, investigationId:i.id, scope:i.scope, start:i.start, end:i.end });
  }
  setNightFailure(id: string, code?: Investigation['aiFailure']) {
    this.writable();
    this.saveInvestigation({ ...this.getInvestigation(id), aiFailure:code });
  }
  setProfile(topic: string, value: string) {
    this.writable();
    if (!Object.hasOwn(profileFields,topic) || value.length > 2048) throw new Error('INVALID_FACT');
    const owner = this.rows<Investigation>('investigations')[0];
    if (owner) return this.setFact(owner.id,{ topic,scope:'profile',value:value.trim() || null });
    const fact: Fact = {id:randomUUID(),scope:'profile',topic,value:value.trim() || null,status:value.trim() ? 'known':'unknown',updatedAt:iso(),revision:1};
    this.db.prepare("INSERT OR REPLACE INTO facts (id,owner,topic,data) VALUES (?,'profile',?,?)").run(fact.id,topic,JSON.stringify(fact));
    return fact;
  }
  /** A report may be created from unreviewed imports. Keep a suggestion for tonight
   * without fabricating a night result or rewriting an older night's feedback. */
  planForTonight(night:string, action:string) {
    this.writable();
    if (!validNight(night) || !action.trim()) throw new Error('INVALID_FEEDBACK');
    this.db.prepare('INSERT OR REPLACE INTO planned_actions(night,id,action) VALUES(?,?,?)').run(night,randomUUID(),action);
  }
  checkPlannedAction(id:string,choice:Checkin) {
    this.writable();
    if (!this.db.prepare('UPDATE planned_actions SET checkin=? WHERE id=? AND checkin IS NULL').run(choice,id).changes) {
      throw new Error('INVALID_FEEDBACK');
    }
  }
  usePlannedAction(report:Report, plan:PlannedAction) {
    this.transaction(()=>{
      this.recordFeedback(report.id,'accepted');
      this.db.prepare('DELETE FROM planned_actions WHERE id=?').run(plan.id);
    });
  }
  deleteNight(id: string) {
    this.writable();
    const night = investigationNight(this.getInvestigation(id));
    this.transaction(() => {
      this.db.prepare('INSERT OR IGNORE INTO hidden_nights VALUES (?)').run(night);
      this.db.prepare('DELETE FROM planned_actions WHERE night=?').run(night);
      this.db.prepare('DELETE FROM night_messages WHERE owner=?').run(id);
      this.deleteInvestigation(id);
    });
  }
  messages(owner: string): ChatMessage[] {
    return this.db.prepare('SELECT data FROM night_messages WHERE owner=? ORDER BY rowid').all(owner).map(r => parse<ChatMessage>(r)!);
  }
  saveMessage(owner: string, message: ChatMessage) {
    this.writable();
    this.db.prepare('INSERT INTO night_messages (id,owner,data) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data')
      .run(message.id,owner,JSON.stringify(message));
  }

  private writable(): void { if (this.importing) throw new Error('IMPORT_IN_PROGRESS'); }
  private transaction<T>(operation: () => T): T {
    if (this.db.isTransaction) return operation();
    this.db.exec('BEGIN IMMEDIATE');
    const previousExports = new Map(this.pendingExports);
    const previousDeleted = new Set(this.pendingDeletedReports);
    let value: T;
    try { value = operation(); this.db.exec('COMMIT'); }
    catch (error) { this.db.exec('ROLLBACK'); this.pendingExports = previousExports; this.pendingDeletedReports = previousDeleted; throw error; }
    this.flushExports();
    return value;
  }
  private rows<T>(table: 'investigations' | 'imports' | 'reports' | 'feedback'): T[] {
    return this.db.prepare(`SELECT data FROM ${table}${table === 'feedback' ? ' ORDER BY id' : ''}`).all().map(row => parse<T>(row) as T);
  }
  private saveInvestigation(value: Investigation): void {
    this.db.prepare('INSERT INTO investigations (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(value.id, JSON.stringify(value));
  }
  private factsFor(id: string): Fact[] {
    const investigation = this.getInvestigation(id);
    return projectFacts(this.db.prepare("SELECT data FROM facts WHERE owner = 'profile' OR owner = ? ORDER BY rowid").all(investigation.sleepEpisodeId ?? id).map(row => parse<Fact>(row) as Fact));
  }
  private saveEpisode(episode: SleepEpisode): void {
    this.db.prepare('INSERT INTO sleep_episodes (id,investigation_id,data) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(episode.id, episode.investigationId, JSON.stringify(episode));
  }
  getInvestigation(id: string): Investigation {
    const value = parse<Investigation>(this.db.prepare('SELECT data FROM investigations WHERE id=?').get(id));
    if (!value) throw new Error('INVESTIGATION_NOT_FOUND');
    return value;
  }
  selectInvestigation(id: string): Investigation { return this.getInvestigation(id); }

  savePlan(id: string, input: InvestigationPlanInput): InvestigationPlan {
    this.writable();
    const investigation = this.getInvestigation(id);
    const plan = validateInvestigationPlan(input, investigation.revision);
    investigation.plan = plan;
    this.saveInvestigation(investigation);
    return plan;
  }

  setLanguage(id: string, language: Language): Investigation {
    this.writable();
    if (!['zh', 'en'].includes(language)) throw new Error('INVALID_LANGUAGE');
    const investigation = this.getInvestigation(id);
    const definitions = investigation.night ? nightQuestions : questionDefinitions;
    const previousDefinitions = definitions(investigation.language);
    investigation.language = language;
    for (const field of ['pendingQuestion', 'pausedQuestion'] as const) if (investigation[field]) {
      const question = investigation[field]!;
      const original = previousDefinitions.find(q => q.topic === question.topic && q.scope === question.scope);
      if (!original || original.text !== question.text || original.reason !== question.reason) continue;
      const translated = definitions(language).find(q => q.topic === question.topic && q.scope === question.scope);
      if (translated) investigation[field] = { id: question.id, ...translated };
    }
    this.saveInvestigation(investigation);
    return investigation;
  }

  snapshot(activeId?: string, library?: SleepCandidate[]): DomainSnapshot {
    const investigations = this.rows<Investigation>('investigations').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const active = activeId ? investigations.find(i => i.id === activeId) : investigations[0];
    const facts = active ? this.factsFor(active.id) : projectFacts(this.db.prepare("SELECT data FROM facts WHERE owner='profile'").all().map(row => parse<Fact>(row) as Fact));
    const reports = this.rows<Report>('reports').sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.revision - a.revision);
    // A many-year export must not make the welcome screen load every observation.
    const candidateRecords = library ? [] : this.db.prepare("SELECT r.data FROM health_records r WHERE r.type='sleep' AND EXISTS (SELECT 1 FROM import_records ir JOIN imports i ON i.id=ir.import_id WHERE ir.record_id=r.id) ORDER BY r.start DESC LIMIT 5000").all().map(row => parse<HealthRecord>(row) as HealthRecord);
    const candidates = library ?? identifyCandidates(candidateRecords).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 100);
    const canResume = Boolean(active && !active.pendingQuestion && (active.pausedQuestion || questionDefinitions(active.language).some(q => !facts.some(f => f.scope === q.scope && f.topic === q.topic))));
    const hasCurrentReport = Boolean(active && reports.some(report => report.investigationId === active.id
      && (report.sleepEpisodeId ?? report.investigationId) === (active.sleepEpisodeId ?? active.id)
      && report.status === 'complete' && report.factRevision === active.revision));
    return { investigations, active, facts, imports: this.rows<ImportSummary>('imports'), candidates, reports, feedback: this.rows<Feedback>('feedback'), question: active?.pendingQuestion, canResume,
      collectionProgress: active ? collectionProgress(active, facts, hasCurrentReport) : undefined };
  }

  createInvestigation(goal: string, language: Language, scope: SleepScope = 'main'): Investigation {
    this.writable();
    if (!goal.trim() || goal.length > 10_000) throw new Error('INVALID_GOAL');
    if (!['zh', 'en'].includes(language) || !['main', 'nap', 'segment'].includes(scope)) throw new Error('INVALID_INVESTIGATION');
    const id = randomUUID();
    const investigation: Investigation = { id, sleepEpisodeId: id, goal: goal.trim(), language, scope, createdAt: iso(), revision: 1, status: 'collecting' };
    this.transaction(() => {
      this.saveInvestigation(investigation);
      this.saveEpisode({ id, investigationId: id, scope });
      this.nextQuestion(id);
    });
    return this.getInvestigation(investigation.id);
  }

  private invalidate(id: string): void {
    const investigation = this.getInvestigation(id);
    investigation.revision += 1;
    // A retained plan with an earlier revision is stale; guidance will not use its steps.
    investigation.status = 'collecting';
    this.saveInvestigation(investigation);
    for (const row of this.db.prepare('SELECT data FROM reports WHERE investigation_id=?').all(id)) {
      const report = parse<Report>(row)!;
      if (report.status !== 'stale') {
        report.status = 'stale';
        report.markdown = renderReport(report);
        this.db.prepare('UPDATE reports SET data=? WHERE id=?').run(JSON.stringify(report), report.id);
        this.pendingExports.set(report.id, report);
      }
    }
  }

  setTarget(id: string, target: { start: string; end: string; source: string; scope?: SleepScope }): Investigation {
    this.writable();
    if (!Number.isFinite(Date.parse(target.start)) || !Number.isFinite(Date.parse(target.end)) || Date.parse(target.end) <= Date.parse(target.start) || !target.source.trim()) throw new Error('INVALID_TARGET');
    if (target.scope && !['main', 'nap', 'segment'].includes(target.scope)) throw new Error('INVALID_SCOPE');
    this.transaction(() => {
      const investigation = this.getInvestigation(id);
      const normalized: SleepTarget = { start: new Date(target.start).toISOString(), end: new Date(target.end).toISOString(), source: target.source, scope: target.scope ?? investigation.scope };
      if (investigation.start === normalized.start && investigation.end === normalized.end && investigation.source === normalized.source && investigation.scope === normalized.scope) return;
      const episodes = this.db.prepare('SELECT data FROM sleep_episodes WHERE investigation_id=? ORDER BY rowid').all(id).map(row => parse<SleepEpisode>(row)!);
      const episode = selectSleepEpisode(episodes, normalized) ?? { id: randomUUID(), investigationId: id, scope: normalized.scope };
      if (!episode.start) { episode.start = normalized.start; episode.end = normalized.end; this.saveEpisode(episode); }
      if (episode.id !== investigation.sleepEpisodeId) delete investigation.plan;
      // Device/window-specific questions cannot follow the user to a different target.
      delete investigation.pendingQuestion;
      delete investigation.pausedQuestion;
      Object.assign(investigation, normalized, { sleepEpisodeId: episode.id });
      this.saveInvestigation(investigation);
      this.invalidate(id);
      this.nextQuestion(id);
    });
    return this.getInvestigation(id);
  }

  getRecords(query: RecordQuery = {}): HealthRecord[] {
    if (query.start && query.end && Date.parse(query.start) >= Date.parse(query.end)) throw new Error('INVALID_TIME_RANGE');
    const conditions = ['EXISTS (SELECT 1 FROM import_records ir JOIN imports i ON i.id=ir.import_id WHERE ir.record_id=r.id)'];
    const values: string[] = [];
    if (query.start) { if (!Number.isFinite(Date.parse(query.start))) throw new Error('INVALID_DATE'); conditions.push('r.end >= ?'); values.push(new Date(query.start).toISOString()); }
    if (query.end) { if (!Number.isFinite(Date.parse(query.end))) throw new Error('INVALID_DATE'); conditions.push('r.start <= ?'); values.push(new Date(query.end).toISOString()); }
    if (query.source) { conditions.push('r.source = ?'); values.push(query.source); }
    if (query.type) { conditions.push('r.type = ?'); values.push(query.type); }
    const rows = this.db.prepare(`SELECT r.data FROM health_records r WHERE ${conditions.join(' AND ')} ORDER BY r.start,r.id LIMIT ?`).all(...values, MAX_QUERY_RECORDS + 1);
    if (rows.length > MAX_QUERY_RECORDS) throw new Error('QUERY_TOO_LARGE_NARROW_TIME_RANGE');
    return rows.map(row => parse<HealthRecord>(row) as HealthRecord);
  }

  async importFile(path: string, options: { signal?: AbortSignal; onProgress?: (count: number) => void } = {}): Promise<ImportSummary> {
    this.writable();
    if (options.signal?.aborted) throw new Error('IMPORT_CANCELLED');
    this.db.exec('BEGIN IMMEDIATE');
    this.importing = true;
    const importId = randomUUID();
    let existing = 0;
    const insert = this.db.prepare('INSERT OR IGNORE INTO health_records (id,type,source,start,end,data) VALUES (?,?,?,?,?,?)');
    const link = this.db.prepare('INSERT OR IGNORE INTO import_records (import_id,record_id) VALUES (?,?)');
    try {
      const { summary } = await importAppleHealth(path, { ...options, onRecord: record => {
        if (options.signal?.aborted) throw new Error('IMPORT_CANCELLED');
        const result = insert.run(record.id, record.type, record.source, new Date(record.start).toISOString(), new Date(record.end).toISOString(), JSON.stringify(record));
        if (Number(result.changes) === 0) existing += 1;
        link.run(importId, record.id);
      } });
      if (options.signal?.aborted) throw new Error('IMPORT_CANCELLED');
      if (this.desktop && !this.db.prepare("SELECT 1 FROM import_records ir JOIN health_records r ON ir.record_id=r.id WHERE ir.import_id=? AND r.type='sleep' LIMIT 1").get(importId)) throw new Error('IMPORT_NO_SLEEP');
      const result: ImportSummary = { ...summary, id: importId, duplicateCount: summary.duplicateCount + existing };
      this.db.prepare('INSERT INTO imports (id,data) VALUES (?,?)').run(importId, JSON.stringify(result));
      if (existing < summary.recordCount) this.clearLibraryCache();
      for (const investigation of this.rows<Investigation>('investigations')) {
        if (investigation.night) {
          if (existing < summary.recordCount && investigation.step === 'result') this.refreshImportedNight(investigation);
          continue;
        }
        if (investigation.start && investigation.end && (!result.start || Date.parse(result.start) <= Date.parse(investigation.end)) && (!result.end || Date.parse(result.end) >= Date.parse(investigation.start))) this.invalidate(investigation.id);
      }
      this.db.exec('COMMIT');
      this.flushExports();
      return result;
    } catch (error) { if (this.db.isTransaction) { this.db.exec('ROLLBACK'); this.pendingExports.clear(); this.clearLibraryCache(); }
      if (this.desktop) throw new Error(options.signal?.aborted ? 'IMPORT_CANCELLED' : 'IMPORT_NO_SLEEP');
      throw error; }
    finally { this.importing = false; }
  }

  /** Compare the values the person saw, not the date span of a whole export. A first
   * matching import can supply a previous self-report without erasing the old version. */
  private refreshImportedNight(i: Investigation) {
    if (!i.night) return;
    const latest = parse<Report>(this.db.prepare('SELECT data FROM reports WHERE investigation_id=? ORDER BY rowid DESC LIMIT 1').get(i.id));
    if (!latest?.nightRow) return;
    const candidates = this.candidateList(i.language);
    if (!i.start) {
      const c = bestCandidate(candidates,i.night);
      if (!c || c.id===i.omittedCandidate) return;
      Object.assign(i,{start:c.start,end:c.end,source:c.source});
      this.saveEpisodeAfterInvestigation(i);
    }
    const row = rowForNight(i,this.factsFor(i.id),candidates,this.samples);
    if (latest.status!=='stale' && reportInputHash([latest.nightRow])!==reportInputHash([row])) this.invalidate(i.id);
  }

  setFact(id: string, input: FactInput): Fact {
    this.writable();
    const investigation = this.getInvestigation(id);
    if (!/^[a-zA-Z][a-zA-Z0-9_.-]{0,100}$/.test(input.topic) || !['profile', 'sleep'].includes(input.scope)) throw new Error('INVALID_FACT');
    if (input.status && !['known', 'unknown'].includes(input.status)) throw new Error('INVALID_FACT_STATUS');
    if (typeof input.value === 'number' && !Number.isFinite(input.value)) throw new Error('INVALID_FACT_VALUE');
    if (!['string', 'number', 'boolean'].includes(typeof input.value) && input.value !== null) throw new Error('INVALID_FACT_VALUE');
    if (typeof input.value === 'string' && input.value.length > 20_000) throw new Error('FACT_TOO_LONG');
    input = normalizeFactInput(input);
    const status = input.status ?? (input.value === null ? 'unknown' : 'known');
    const originalUnknown = status === 'unknown' && typeof input.value === 'string' && input.value.trim()
      ? { kind: 'uncertain' as const, original: input.value } : undefined;
    const uncertainty = validateFactUncertainty(input.uncertainty === undefined ? originalUnknown : input.uncertainty, input.value);
    const owner = input.scope === 'profile' ? 'profile' : investigation.sleepEpisodeId ?? id;
    const previous = parse<Fact>(this.db.prepare('SELECT data FROM facts WHERE owner=? AND topic=?').get(owner, input.topic));
    const related = this.db.prepare('SELECT data FROM facts WHERE owner=?').all(owner).map(row => parse<Fact>(row)!).filter(fact => canonicalFactTopic(fact.topic, fact.scope) === input.topic);
    const fact: Fact = { id: previous?.id ?? randomUUID(), topic: input.topic, value: status === 'unknown' ? null : input.value, status, scope: input.scope, ...(uncertainty ? { uncertainty } : {}), investigationId: input.scope === 'sleep' ? id : undefined, ...(input.scope === 'sleep' ? { sleepEpisodeId: owner } : {}), revision: Math.max(0, ...related.map(fact => fact.revision)) + 1, updatedAt: new Date(Math.max(Date.now(), ...related.map(fact => factTime(fact) + 1))).toISOString() };
    this.transaction(() => {
      this.db.prepare('INSERT OR REPLACE INTO facts (id,owner,topic,data) VALUES (?,?,?,?)').run(fact.id, owner, input.topic, JSON.stringify(fact));
      const affected = input.scope === 'profile' ? this.rows<Investigation>('investigations') : [this.getInvestigation(id)];
      for (const investigation of affected) {
        for (const field of ['pendingQuestion', 'pausedQuestion'] as const) {
          if (investigation[field]?.scope === fact.scope && canonicalFactTopic(investigation[field]!.topic, fact.scope) === fact.topic) delete investigation[field];
        }
        this.saveInvestigation(investigation);
        this.invalidate(investigation.id);
      }
    });
    return fact;
  }

  nextQuestion(id: string): Question | undefined {
    const investigation = this.getInvestigation(id);
    if (investigation.status === 'reported' || investigation.pausedQuestion) return undefined;
    if (investigation.pendingQuestion) return investigation.pendingQuestion;
    this.writable();
    const facts = this.factsFor(id);
    const definition = investigation.night ? nextNightQuestion(investigation,facts) : questionDefinitions(investigation.language).find(q => !facts.some(f => f.scope === q.scope && f.topic === q.topic));
    if (!definition) { investigation.status = 'ready'; this.saveInvestigation(investigation); return undefined; }
    const question = { id: randomUUID(), ...definition };
    investigation.pendingQuestion = question;
    this.saveInvestigation(investigation);
    return question;
  }

  saveQuestion(id: string, question: Question): Question {
    this.writable();
    if (!question.text.trim() || question.text.length > 4_000 || !/^[a-zA-Z][a-zA-Z0-9_.-]{0,100}$/.test(question.topic) || !['sleep', 'profile'].includes(question.scope)) throw new Error('INVALID_QUESTION');
    const investigation = this.getInvestigation(id);
    if (investigation.night && (!canAskNight(investigation, question) || investigation.step !== 'questions')) throw new Error('QUESTION_LIMIT');
    if (question.options && (!Array.isArray(question.options) || question.options.length > 6 || question.options.some(o => typeof o !== 'string' || !o.trim() || o.length > 12))) throw new Error('INVALID_QUESTION');
    delete investigation.pausedQuestion;
    investigation.pendingQuestion = { ...question, topic: canonicalFactTopic(question.topic, question.scope), id: question.id || randomUUID() };
    investigation.status = 'collecting';
    this.saveInvestigation(investigation);
    return investigation.pendingQuestion;
  }

  /** Resume collection explicitly; viewing a report or reopening the app never restarts questions. */
  resumeCollection(id: string): Question | undefined {
    this.writable();
    return this.transaction(() => {
      const investigation = this.getInvestigation(id);
      if (investigation.pausedQuestion) {
        investigation.pendingQuestion = investigation.pausedQuestion;
        delete investigation.pausedQuestion;
      }
      investigation.status = 'collecting';
      this.saveInvestigation(investigation);
      // Legacy reports discarded their question. Recover the first unhandled
      // fixed topic, without fabricating a deleted custom question.
      return this.nextQuestion(id);
    });
  }

  pauseCollection(id: string): void {
    this.writable();
    this.savePausedCollection(this.getInvestigation(id));
  }

  private savePausedCollection(investigation: Investigation): void {
    if (investigation.pendingQuestion) investigation.pausedQuestion = investigation.pendingQuestion;
    delete investigation.pendingQuestion;
    investigation.status = 'reported';
    if (investigation.night) investigation.step = 'result';
    this.saveInvestigation(investigation);
  }

  answer(id: string, value: FactValue, skip = false): Fact {
    const question = this.getInvestigation(id).pendingQuestion ?? this.nextQuestion(id);
    if (!question) throw new Error('NO_PENDING_QUESTION');
    return this.transaction(() => {
      const fact = this.setFact(id, { topic: question.topic, scope: question.scope, value, status: skip || value === null ? 'unknown' : 'known' });
      const i = this.getInvestigation(id);
      if (i.night) {
        (i.answered ??= []).push(question.scope + ':' + fact.topic);
        this.saveInvestigation(i);
      }
      this.nextQuestion(id);
      return fact;
    });
  }

  buildReport(id: string, aiInterpretation?: string, aiAction?: string, headline?: string): Report {
    this.writable();
    if ((aiInterpretation?.length ?? 0) > 30_000 || (aiAction?.length ?? 0) > 2_000) throw new Error('REPORT_TEXT_TOO_LONG');
    const investigation = this.getInvestigation(id);
    const records = investigation.start && investigation.end ? this.getRecords({ start: investigation.start, end: investigation.end, source: investigation.source }) : [];
    const analysis: Analysis = analyzeRecords(records, { start: investigation.start, end: investigation.end, source: investigation.source });
    const previousReports = this.rows<Report>('reports');
    const existing = previousReports.filter(r => r.investigationId === id);
    const timeline = buildTimeline(records, investigation);
    const content = { ...reportContent(investigation, this.factsFor(id), analysis, this.rows<Feedback>('feedback'), aiInterpretation, aiAction, previousReports), timeline: timeline.timeline };
    if (investigation.night) {
      const row = rowForNight(investigation,this.factsFor(id),this.candidateList(investigation.language),this.samples,existing.at(-1)?.reportedFacts);
      content.nightRow = row;
      content.summary = headline?.trim() || nightSummary(row,investigation.language);
      const rejected = this.rows<Feedback>('feedback').filter(f => f.choice === 'cannot' || f.choice === 'unhelpful')
        .flatMap(f => existing.find(r => r.id === f.reportId)?.action ?? []);
      content.action = aiAction?.trim() || tonightAction(row,investigation.language,rejected);
      content.title = row.label;
    }
    if (timeline.truncated) content.limitations.push(investigation.language === 'zh' ? '时间线较长，仅展示前 200 段；指标仍基于全部选定记录计算。' : 'The timeline is long; only its first 200 segments are shown. Metrics still use all selected records.');
    const latest = existing.reduce<Report | undefined>((selected, report) => !selected || report.revision > selected.revision ? report : selected, undefined);
    // Returning to an earlier action after updated feedback is a new current
    // revision. Only repeating the latest content may reuse a previous report.
    const unchanged = latest?.status === 'complete' && Object.entries(content).every(([key, value]) => JSON.stringify(latest[key as keyof Report]) === JSON.stringify(value)) ? latest : undefined;
    if (unchanged) { this.savePausedCollection(investigation); this.exportReport(unchanged); return unchanged; }
    const report: Report = { id: randomUUID(), revision: existing.reduce((max, r) => Math.max(max, r.revision), 0) + 1, createdAt: iso(), ...content, markdown: '' };
    report.markdown = renderReport(report);
    this.transaction(() => {
      this.db.prepare('INSERT INTO reports (id,investigation_id,data) VALUES (?,?,?)').run(report.id, id, JSON.stringify(report));
      this.savePausedCollection(investigation);
    });
    this.exportReport(report);
    return report;
  }

  private exportReport(report: Report): void {
    if (this.desktop || report.nightRow) return;
    for (const [extension, content] of [['json', JSON.stringify(report, null, 2)], ['md', report.markdown]]) {
      const path = join(this.home, 'reports', `${report.id}.${extension}`);
      const temporary = `${path}.tmp`;
      writeFileSync(temporary, content, { encoding: 'utf8', mode: 0o600 });
      renameSync(temporary, path);
    }
  }

  private flushExports(): void {
    for (const id of this.pendingDeletedReports) {
      for (const extension of ['json', 'md', 'json.tmp', 'md.tmp']) rmSync(join(this.home, 'reports', `${id}.${extension}`), { force: true });
      this.pendingDeletedReports.delete(id);
    }
    for (const [id, report] of this.pendingExports) { this.exportReport(report); this.pendingExports.delete(id); }
  }

  private deleteLinkedReports(investigationIds: string[]): void {
    const ids = new Set(investigationIds);
    for (const report of this.rows<Report>('reports')) if (ids.has(report.investigationId)) {
      this.db.prepare('DELETE FROM reports WHERE id=?').run(report.id);
      this.pendingExports.delete(report.id);
      this.pendingDeletedReports.add(report.id);
    }
  }

  deleteFact(factId: string): void {
    this.writable();
    const fact = parse<Fact>(this.db.prepare('SELECT data FROM facts WHERE id=?').get(factId));
    if (!fact) throw new Error('FACT_NOT_FOUND');
    this.transaction(() => {
      const owner = fact.scope === 'profile' ? 'profile' : fact.sleepEpisodeId ?? fact.investigationId;
      const topic = canonicalFactTopic(fact.topic, fact.scope);
      // Deleting the currently projected fact removes every legacy synonym too;
      // an earlier value must never reappear after the user deletes information.
      const related = this.db.prepare('SELECT data FROM facts WHERE owner=?').all(owner!).map(row => parse<Fact>(row)!).filter(item => canonicalFactTopic(item.topic, item.scope) === topic);
      for (const item of related) this.db.prepare('DELETE FROM facts WHERE id=?').run(item.id);
      const affected = fact.scope === 'profile' ? this.rows<Investigation>('investigations') : [this.getInvestigation(fact.investigationId!)];
      this.deleteLinkedReports(affected.map(item => item.id));
      for (const investigation of affected) {
        delete investigation.pendingQuestion;
        delete investigation.pausedQuestion;
        delete investigation.plan;
        this.saveInvestigation(investigation);
        this.invalidate(investigation.id);
      }
    });
  }

  clearProfile(): void {
    this.writable();
    this.transaction(() => {
      this.db.prepare("DELETE FROM facts WHERE owner='profile'").run();
      const investigations = this.rows<Investigation>('investigations');
      this.deleteLinkedReports(investigations.map(item => item.id));
      for (const investigation of investigations) {
        delete investigation.pendingQuestion;
        delete investigation.pausedQuestion;
        delete investigation.plan;
        this.saveInvestigation(investigation);
        this.invalidate(investigation.id);
      }
    });
  }

  recordFeedback(reportId: string, choice: Feedback['choice'], note?: string): Feedback {
    this.writable();
    if (!this.db.prepare('SELECT id FROM reports WHERE id=?').get(reportId)) throw new Error('REPORT_NOT_FOUND');
    if (!['helped', 'accepted', 'cannot', 'unhelpful', 'later'].includes(choice) || (note?.length ?? 0) > 4_000) throw new Error('INVALID_FEEDBACK');
    const feedback: Feedback = { reportId, choice, note: note?.trim() || undefined, createdAt: iso() };
    this.db.prepare('INSERT INTO feedback (report_id,data) VALUES (?,?)').run(reportId, JSON.stringify(feedback));
    return feedback;
  }

  deleteInvestigation(id: string): void {
    this.writable();
    this.getInvestigation(id);
    this.transaction(() => {
      this.deleteLinkedReports([id]);
      this.db.prepare('DELETE FROM facts WHERE owner=? OR owner IN (SELECT id FROM sleep_episodes WHERE investigation_id=?)').run(id, id);
      this.db.prepare('DELETE FROM investigations WHERE id=?').run(id);
    });
  }

  deleteImport(id: string): void {
    this.writable();
    const summary = parse<ImportSummary>(this.db.prepare('SELECT data FROM imports WHERE id=?').get(id));
    if (!summary) throw new Error('IMPORT_NOT_FOUND');
    this.clearLibraryCache();
    this.transaction(() => {
      this.db.prepare('DELETE FROM imports WHERE id=?').run(id);
      this.db.exec('DELETE FROM health_records WHERE NOT EXISTS (SELECT 1 FROM import_records WHERE import_records.record_id=health_records.id)');
      const investigations = this.rows<Investigation>('investigations');
      const affected = investigations.filter(investigation => investigation.start && investigation.end && (!investigation.source || summary.sources.includes(investigation.source)) && (!summary.start || Date.parse(summary.start) <= Date.parse(investigation.end)) && (!summary.end || Date.parse(summary.end) >= Date.parse(investigation.start)));
      this.deleteLinkedReports(affected.filter(i=>!i.night).map(item => item.id));
      // Candidate summaries are visible before a target is selected, so even an
      // unselected investigation can have a follow-up quoting the removed import.
      for (const investigation of investigations) {
        if (investigation.night) continue;
        delete investigation.pendingQuestion;
        delete investigation.pausedQuestion;
        delete investigation.plan;
        this.saveInvestigation(investigation);
      }
      for (const investigation of affected) {
        if (investigation.night) this.refreshImportedNight(investigation);
        else this.invalidate(investigation.id);
      }
    });
  }

  close(): void { this.writable(); this.db.close(); }
}
