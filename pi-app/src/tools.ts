import { randomUUID } from 'node:crypto';
import { Type, type Static, type TObject, type TProperties } from 'typebox';
import { Value } from 'typebox/value';
import { SleepStore } from './domain/index.js';
import { buildInvestigationGuidance } from './domain/investigation.js';
import { analyzeRecords } from './health/index.js';
import { analyzeHealthEvidence, parseZonedTimestamp } from './health/evidence.js';
import { reportsForEpisode } from './shared/episode.js';
import { canonicalFactTopic, FACT_CONTRACT_GUIDANCE } from './shared/fact-contract.js';
import { questionDefinitions } from './domain/questions.js';

const text = (maxLength = 4000) => Type.String({ minLength: 1, maxLength });
const scope = Type.Union([Type.Literal('profile'), Type.Literal('sleep')]);
const sleepScope = Type.Union([Type.Literal('main'), Type.Literal('nap'), Type.Literal('segment')]);
const measurement = Type.Union(['sleep', 'heartRate', 'hrv', 'respiratoryRate', 'oxygenSaturation'].map(value => Type.Literal(value)));
const windowFields = { start: Type.Optional(text(80)), end: Type.Optional(text(80)) };

export interface SleepTool {
  name: string;
  label: string;
  description: string;
  parameters: TObject;
  readOnly: boolean;
  execute(params: unknown, signal?: AbortSignal): Promise<unknown>;
}

/** One deterministic interface, used by Pi, CLI and MCP. No model or credentials. */
export function createSleepTools(store: SleepStore, options: { investigationId?: () => string; episodeId?: string; onChange?: () => void } = {}): SleepTool[] {
  function tool<P extends TProperties>(name: string, label: string, description: string, fields: P, readOnly: boolean,
    execute: (params: Static<TObject<P>>, id: string, signal?: AbortSignal) => unknown | Promise<unknown>, scoped = true): SleepTool {
    const parameters = Type.Object({ ...fields, ...(scoped && !options.investigationId ? { investigationId: text(100) } : {}) }, { additionalProperties: false });
    return { name, label, description, parameters, readOnly, execute: async (raw, signal) => {
      if (!Value.Check(parameters, raw)) throw new Error('INVALID_TOOL_ARGUMENTS');
      if (signal?.aborted) throw new Error('CANCELLED');
      const params = raw as Static<TObject<P>> & { investigationId?: string };
      const id = scoped ? options.investigationId?.() ?? params.investigationId! : '';
      if (scoped) {
        const investigation = store.getInvestigation(id);
        if (options.episodeId !== undefined && options.episodeId !== (investigation.sleepEpisodeId ?? investigation.id)) throw new Error('EPISODE_CHANGED');
      }
      const result = await execute(params, id, signal);
      if (!readOnly) options.onChange?.();
      return result;
    } };
  }
  function window(id: string, params: { start?: string; end?: string }) {
    const active = store.getInvestigation(id);
    if (!active.start || !active.end || !active.source) throw new Error('TARGET_REQUIRED');
    const start = params.start ?? active.start, end = params.end ?? active.end;
    if (!Number.isFinite(Date.parse(start)) || !Number.isFinite(Date.parse(end)) || Date.parse(start) < Date.parse(active.start) || Date.parse(end) > Date.parse(active.end) || Date.parse(end) <= Date.parse(start)) throw new Error('INVALID_QUERY_RANGE');
    return { start, end, source: active.source };
  }
  const tools = [
    tool('sleep_context', 'Sleep context', 'Read current episode facts, pending question, uncertainty and plan status. Corrected facts and the selected sleepEpisodeId supersede chat history. Never restore another episode\'s statements. Without investigationId, list investigations for explicit selection.',
      options.investigationId ? {} : { investigationId: Type.Optional(text(100)) }, true, params => sleepContext(store, options.investigationId?.() ?? (params as { investigationId?: string }).investigationId), false),
    tool('sleep_fact', 'Save a fact', `A correction replaces the previous fact. ${FACT_CONTRACT_GUIDANCE}`, {
      topic: Type.String({ minLength: 1, maxLength: 101, description: 'For this sleep use sleep_duration_hours (hours), remembered_awakenings (count), recovery (feeling after waking), recent_context (other context). Profile keys include age_range, usual_schedule, work_pattern. Other keys remain custom facts.' }), value: Type.Union([Type.String({ maxLength: 20000 }), Type.Number(), Type.Boolean(), Type.Null()]), scope,
      status: Type.Optional(Type.Union([Type.Literal('known'), Type.Literal('unknown')])),
      uncertainty: Type.Optional(Type.Object({ kind: Type.Union([Type.Literal('approximate'), Type.Literal('range'), Type.Literal('uncertain')]), original: text(), lower: Type.Optional(Type.Number()), upper: Type.Optional(Type.Number()), unit: Type.Optional(text(40)) }, { additionalProperties: false })),
    }, false, (params, id) => store.setFact(id, params)),
    tool('sleep_resume', 'Continue adding information', 'Resume the saved question only when the user asks to continue adding information. This does not change facts or invalidate reports. If all fixed questions are already handled, returns no pending question. Never call this just because a report was created.', {}, false, (_params, id) => {
      store.resumeCollection(id);
      return sleepContext(store, id);
    }),
    tool('sleep_question', 'One follow-up', 'Persist one useful next question before asking it. Already known or skipped topics require a specific reason explaining what new distinction needs clarification; do not repeat a question or reuse its generic questionnaire reason. Respect skipped answers and direct report requests.', {
      topic: text(101), text: text(), reason: Type.Optional(text()), scope,
      options: Type.Optional(Type.Array(text(12), { maxItems: 6 })), multi: Type.Optional(Type.Boolean()),
    }, false, (params, id) => {
      const topic = canonicalFactTopic(params.topic, params.scope);
      const answered = store.snapshot(id).facts.some(fact => fact.scope === params.scope && fact.topic === topic);
      if (answered) {
        const reason = params.reason?.trim() ?? '';
        const generic = [...questionDefinitions('zh'), ...questionDefinitions('en')].some(question => question.reason === reason);
        if (reason.length < 8 || (reason.match(/\p{L}/gu)?.length ?? 0) < 4 || reason === params.text.trim() || generic || /^(?:clarify|clarification|confirm|confirmation|need more info|more information|to understand better|补充信息|进一步了解|需要确认|需要澄清)[.!。！]*$/i.test(reason)) throw new Error('QUESTION_ALREADY_ANSWERED');
      }
      return store.saveQuestion(id, { id: randomUUID(), ...params, topic, ...(store.getInvestigation(id).night ? { ai: true } : {}) });
    }),
    tool('sleep_target', 'Select sleep', 'Set episode and source only after the user explicitly selects or unambiguously identifies them. Time strings must include a timezone. Never silently select the newest episode. When sleepEpisodeId changes, read sleep_context again and use only its current facts; another episode\'s statements need explicit user confirmation.', {
      start: text(80), end: text(80), source: text(500), scope: Type.Optional(sleepScope),
    }, false, (params, id) => {
      requireZonedTimes(params.start, params.end);
      return store.setTarget(id, params);
    }),
    tool('sleep_data_query', 'Look closer at data', 'Query a bounded window inside the selected sleep, optionally by type. Returns deterministic metrics and up to 200 observations. Missing records are unknown. Do not repeat the same query without new evidence.', {
      ...windowFields, type: Type.Optional(measurement),
    }, true, (params, id) => {
      if (params.start || params.end) requireZonedTimes(params.start, params.end);
      const selected = window(id, params);
      const from = Date.parse(selected.start), to = Date.parse(selected.end);
      const records = store.getRecords({ ...selected, type: params.type }).filter(record => {
        const start = Date.parse(record.start), end = Date.parse(record.end);
        return start === end ? start >= from && start < to : end > from && start < to;
      });
      return { revision: store.getInvestigation(id).revision, window: selected, analysis: analyzeRecords(records, selected), observations: records.slice(0, 200), truncated: records.length > 200 };
    }),
    tool('sleep_report', 'Create report', 'Generate a versioned report now; incomplete facts are allowed. Computed metrics are authoritative. Separate observations, user statements and tentative explanations, state uncertainty and provide one feasible action. Leave interpretation/action empty for a local facts-only report.', {
      interpretation: Type.String({ maxLength: 16000 }), action: Type.String({ maxLength: 2000 }),
    }, false, (params, id) => store.buildReport(id, params.interpretation || undefined, params.action || undefined)),
    tool('sleep_feedback', 'Remember action feedback', 'Save the user expressed response to an action in the currently selected sleep. Select the matching investigation and episode before responding to a historical report.', {
      reportId: text(100), choice: Type.Union(['accepted', 'cannot', 'unhelpful', 'later'].map(value => Type.Literal(value))), note: Type.Optional(text()),
    }, false, (params, id) => {
      const snapshot = store.snapshot(id);
      if (!reportsForEpisode(snapshot.reports, snapshot.active).some(report => report.id === params.reportId)) throw new Error('REPORT_NOT_FOUND');
      return store.recordFeedback(params.reportId, params.choice, params.note);
    }),
    tool('sleep_plan', 'Plan the investigation', 'Persist a short user-visible investigation plan (maximum six steps), with the current context revision. Describe checks and questions, not hidden reasoning. Refresh after facts or target change; PLAN_STALE means read context first. A report request may end investigation immediately.', {
      objective: text(), revision: Type.Integer({ minimum: 1 }), steps: Type.Array(Type.Object({
        id: text(100), kind: Type.Union(['clarify', 'query', 'report'].map(value => Type.Literal(value))), description: text(2000),
        status: Type.Union(['pending', 'done', 'blocked'].map(value => Type.Literal(value))), reason: Type.Optional(text(2000)),
      }, { additionalProperties: false }), { minItems: 1, maxItems: 6 }),
    }, false, (params, id) => store.savePlan(id, params)),
    tool('sleep_health_analysis', 'Analyze health evidence', 'Analyze selected Apple Health sleep/physiology records: coverage, unknown gaps, conflicts, stage transitions and sample median/quartiles. Uses simple-statistics. Same-source only; discrete samples cannot establish continuous physiology, calculate beat-to-beat HRV or diagnose a condition.', windowFields, true, (params, id) => {
      if (params.start || params.end) requireZonedTimes(params.start, params.end);
      const selected = window(id, params);
      return { revision: store.getInvestigation(id).revision, ...analyzeHealthEvidence(store.getRecords(selected), { ...selected, language: store.getInvestigation(id).language }) };
    }),
  ];
  if (!options.investigationId) tools.push(
    tool('sleep_create', 'Start sleep investigation', 'Start a new investigation only when requested. Save its ID and use it explicitly on subsequent calls. Resume an existing investigation with sleep_context.', {
      goal: text(10000), language: Type.Union([Type.Literal('zh'), Type.Literal('en')]), scope: Type.Optional(sleepScope),
    }, false, params => store.createInvestigation(params.goal, params.language, params.scope), false),
    tool('sleep_import', 'Import Apple Health', 'Import a user-selected local Apple Health ZIP/XML file. Never discover health files automatically. Local parsing, atomic/cancellable; existing records are deduplicated. Raw archives are not returned. Tool results entering the host chat may be sent to its model provider.', {
      path: text(4000),
    }, false, async (params, _id, signal) => {
      const imported = await store.importFile(params.path, { signal });
      const { name: _name, ...summary } = imported;
      return summary;
    }, false),
  );
  return tools;
}

function requireZonedTimes(...values: Array<string | undefined>): void {
  if (values.some(value => value !== undefined && !Number.isFinite(parseZonedTimestamp(value)))) throw new Error('TIMEZONE_REQUIRED');
}

export function sleepContext(store: SleepStore, investigationId?: string): unknown {
  if (investigationId) store.getInvestigation(investigationId);
  const snapshot = store.snapshot(investigationId);
  const imports = snapshot.imports.slice(-25).map(({ id, recordCount, sources, start, end, warnings }) => ({ id, recordCount, sources, start, end, warnings }));
  // A discovery list must not feed other investigations' symptom-containing
  // goals into the current episode. Dates and IDs still permit explicit selection.
  const base = { investigations: snapshot.investigations.slice(0, 25).map(({ id, language, scope, revision, status, sleepEpisodeId, start, end, source }) => ({ id, language, scope, revision, status, sleepEpisodeId: sleepEpisodeId ?? id, start, end, source })), candidates: snapshot.candidates.slice(0, 25), imports };
  if (!investigationId) return { ...base, nextAction: 'Choose an investigation explicitly or use sleep_create. No latest investigation is selected implicitly.' };
  const active = snapshot.active!;
  const episodeId = active.sleepEpisodeId ?? active.id;
  const reports = reportsForEpisode(snapshot.reports, active);
  const ids = new Set(reports.map(report => report.id));
  const { id, language, scope, createdAt, revision, start, end, source, pendingQuestion, plan, status } = active;
  const investigation = { id, language, scope, createdAt, revision, start, end, source, pendingQuestion, plan, status, sleepEpisodeId: episodeId,
    goal: episodeId === id ? active.goal : language === 'zh' ? '分析当前选择的睡眠；原调查目标中与其他睡眠相关的自述需要重新确认。' : 'Analyze the selected sleep. Statements in the original investigation goal about another sleep require confirmation.' };
  return { ...base, language: active.language, investigation, facts: snapshot.facts, factContract: FACT_CONTRACT_GUIDANCE, pendingQuestion: snapshot.question, canResume: snapshot.canResume,
    episodeNotice: 'Only the current sleepEpisodeId facts describe this sleep. Profile facts may apply across sleeps. Do not restore historical single-sleep statements from chat, goals, plans or feedback.',
    guidance: buildInvestigationGuidance(active, snapshot.facts),
    feedback: snapshot.feedback.filter(item => ids.has(item.reportId)).slice(-15),
    reports: reports.slice(0, 1).map(report => report.status === 'stale' ? { id: report.id, status: report.status } : { id: report.id, status: report.status, metrics: report.metrics, action: report.action }),
  };
}

const SAFE_CODES = new Set(['INVALID_TOOL_ARGUMENTS', 'UNKNOWN_TOOL', 'CANCELLED', 'BUSY', 'EPISODE_CHANGED', 'TARGET_REQUIRED', 'TIMEZONE_REQUIRED', 'INVALID_QUERY_RANGE', 'PLAN_STALE', 'INVALID_PLAN', 'INVALID_FACT_UNCERTAINTY', 'INVALID_FACT', 'INVALID_FACT_STATUS', 'INVALID_FACT_VALUE', 'FACT_TOO_LONG', 'INVESTIGATION_NOT_FOUND', 'INVALID_GOAL', 'INVALID_INVESTIGATION', 'INVALID_QUESTION', 'QUESTION_ALREADY_ANSWERED', 'INVALID_TARGET', 'INVALID_SCOPE', 'INVALID_TIME_RANGE', 'INVALID_DATE', 'QUERY_TOO_LARGE_NARROW_TIME_RANGE', 'REPORT_NOT_FOUND', 'INVALID_FEEDBACK', 'REPORT_TEXT_TOO_LONG', 'IMPORT_CANCELLED', 'IMPORT_IN_PROGRESS']);
export function safeToolError(error: unknown) {
  const message = error instanceof Error && error.name === 'AbortError' ? 'CANCELLED' : error instanceof Error ? error.message : '';
  const code = SAFE_CODES.has(message) ? message : 'TOOL_FAILED';
  const hints: Record<string, string> = {
    QUESTION_ALREADY_ANSWERED: 'This topic already has a known or skipped answer. Use the saved fact. Ask again only for a necessary new distinction with a specific reason, and do not repeat the generic questionnaire purpose.',
    EPISODE_CHANGED: 'The selected sleep changed. Start a fresh episode session and read sleep_context before continuing; never write facts from the previous episode.',
    PLAN_STALE: 'Read sleep_context and refresh the plan using its current revision.',
    TARGET_REQUIRED: 'Ask one question to select the episode and source; a self-report report is still available.',
    TIMEZONE_REQUIRED: 'Confirm the calendar date and timezone; do not guess from a vague local time.',
    INVALID_FACT_UNCERTAINTY: 'Keep the original wording as a string or unknown null; do not store an approximate/range answer as an exact number.',
    QUERY_TOO_LARGE_NARROW_TIME_RANGE: 'Narrow the time window. Do not retry the same unbounded query.',
    TOOL_FAILED: 'Check the selected file and inputs locally. Raw error details are withheld to avoid exposing private paths or health data.',
  };
  return { code, message: hints[code] ?? 'Check tool arguments and current investigation context before retrying.' };
}
