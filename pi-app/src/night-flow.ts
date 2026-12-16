import { randomUUID } from 'node:crypto';
import type { SleepStore } from './domain/index';
import type { AppSnapshot, ChatMessage, FactValue, Language, Question } from './shared/types';
import type { Interval, NightRow, SleepReport, UndoItem } from './shared/night';
import { addDays, candidateNight, currentNight, investigationNight, nightLabel } from './domain/night';
import { canonicalFactTopic } from './shared/fact-contract';
import { groundedNight, reportFacts, writerFacts } from './domain/sleep-report';
import { rangeText } from './domain/report-format';
import { modelJson, publicError, writeSleepReport, type SleepCompletion } from './agent';

interface Host {
  state(): AppSnapshot;
  select(id?: string): void;
  forget(id: string): void;
  publish(): void;
  completion(): SleepCompletion | undefined;
  expire(): void;
}
const methods = new Set([
  'startNight',
  'chooseNight',
  'answerNight',
  'retryQuestion',
  'checkin',
  'deleteNight',
  'undoDelete',
  'reportCreate',
  'reportRetry',
  'reportRewrite',
  'reportDelete',
  'reportAsk',
  'reportOpen',
  'reportAction',
  'retrySend',
  'anotherAction',
  'editAnswer',
  'setProfile',
  'nightResult',
  'askNight',
]);
const stopped = (signal: AbortSignal) => {
  if (signal.aborted) throw new Error('CANCELLED');
};
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const validText = (v: unknown, max: number): v is string =>
  typeof v === 'string' && !!v.trim() && v.length <= max && !/[·•]/.test(v);
const languageName = (l: Language) => (l === 'zh' ? 'simplified Chinese with 「」' : 'English');

export class NightFlow {
  private pending?: UndoItem;
  private timer?: NodeJS.Timeout;
  private reportId?: string;
  constructor(
    private store: SleepStore,
    private host: Host
  ) {}

  handles(method: string) {
    return methods.has(method);
  }
  project(state: AppSnapshot) {
    state.openReportId = this.reportId;
    state.reportMessages = this.reportId ? this.store.messages(this.reportId) : [];
    if (state.active?.night) state.messages = this.store.messages(state.active.id);
    const item = this.pending;
    if (!item) return state;
    state.undo = item;
    if (item.kind === 'report') state.sleepReports = state.sleepReports?.filter(r => r.id !== item.id);
    else {
      const inv = state.investigations.find(i => i.id === item.id);
      if (!inv) return state;
      const key = investigationNight(inv);
      state.investigations = state.investigations.filter(i => i.id !== item.id);
      state.candidates = state.candidates.filter(c => candidateNight(c) !== key);
      state.past = state.past?.filter(n => n.id !== key);
      state.reports = state.reports.filter(r => r.investigationId !== item.id);
      if (state.active?.id === item.id) {
        state.active = undefined;
        state.question = undefined;
        state.messages = [];
        state.facts = state.facts.filter(f => f.scope === 'profile');
      }
    }
    return state;
  }
  flush() {
    const item = this.pending;
    clearTimeout(this.timer);
    if (!item) return;
    if (item.kind === 'report') {
      this.store.sleepReports.delete(item.id);
      if (this.reportId === item.id) this.reportId = undefined;
    } else {
      this.store.deleteNight(item.id);
      this.host.forget(item.id);
    }
    this.pending = undefined;
  }
  private schedule(item: Omit<UndoItem, 'expires'>) {
    this.flush();
    this.pending = { ...item, expires: Date.now() + 6000 };
    const finish = () => {
      if (this.host.state().busy) {
        this.timer = setTimeout(finish, 100);
        return;
      }
      try {
        this.flush();
      } catch {
        this.pending = undefined;
      }
      this.host.publish();
    };
    this.timer = setTimeout(finish, 6000);
    this.timer.unref();
  }
  private active() {
    const i = this.host.state().active;
    if (!i) throw new Error('TARGET_REQUIRED');
    return i;
  }
  private currentRow(): NightRow {
    const state = this.host.state();
    const n = state.past?.find(n => n.investigationId === state.active?.id);
    if (!n) throw new Error('TARGET_REQUIRED');
    return n.row;
  }
  private failure(error: unknown) {
    const code = publicError(error, 'en').code;
    if (code === 'AUTH_FAILED' || code === 'AUTH_REQUIRED') {
      this.host.expire();
      return 'AUTH_FAILED';
    }
    return 'AI_FAILED';
  }
  private async question(signal: AbortSignal, retry = false) {
    const state = this.host.state(),
      i = this.active();
    if (!i.pendingQuestion) {
      await this.result(signal);
      return;
    }
    const run = this.host.completion();
    if (!run || (i.aiFailure && !retry)) return;
    try {
      const question = modelJson(
        await run(
          `Ask one specific sleep follow-up in ${languageName(state.language)} based on the selected night. Do not ask a known or skipped topic, including recovery. No preamble. Provide 2–6 short answer options each at most 12 characters. Ask at most one profile topic per night. Return JSON only: {"topic":"lower_snake_case","text":"question","scope":"sleep" or "profile","options":["..."],"multi":false}.`,
          {
            night: this.currentRow(),
            facts: state.facts.map(({ scope, topic, value, status }) => ({ scope, topic, value, status })),
            skippedOrAnswered: i.answered,
          },
          signal
        )
      );
      stopped(signal);
      if (
        !isObject(question) ||
        !validText(question.topic, 101) ||
        !validText(question.text, 180) ||
        !['sleep', 'profile'].includes(String(question.scope)) ||
        !Array.isArray(question.options) ||
        question.options.length < 2 ||
        question.options.length > 6 ||
        new Set(question.options).size !== question.options.length ||
        !question.options.every(o => validText(o, 12)) ||
        state.facts.some(
          f => f.topic === canonicalFactTopic(String(question.topic), question.scope as Question['scope'])
        )
      )
        throw new Error('INVALID_QUESTION');
      this.store.saveQuestion(i.id, {
        id: randomUUID(),
        topic: question.topic,
        scope: question.scope as Question['scope'],
        text: question.text,
        options: question.options,
        multi: question.multi === true,
        ai: true,
      });
      this.store.setNightFailure(i.id);
    } catch (error) {
      stopped(signal);
      this.store.setNightFailure(i.id, this.failure(error));
    }
  }
  private async result(signal: AbortSignal, force = false) {
    const state = this.host.state(),
      i = this.active();
    const planned = state.plannedActions?.find(p => p.night === i.night && !p.checkin);
    const finish = (interpretation?: string, action?: string, summary?: string) => {
      const result = this.store.buildReport(i.id, interpretation, planned?.action ?? action, summary);
      if (planned) this.store.usePlannedAction(result, planned);
    };
    const run = this.host.completion();
    if (run && (!i.aiFailure || force)) {
      try {
        const row = this.currentRow();
        const answer = modelJson(
          await run(
            `Write a short everyday explanation for this night in ${languageName(state.language)}. Use only the supplied evidence. Respect gaps and unknowns. No diagnosis, disclaimer or middle dots. Return only JSON {"summary":"one short sentence","interpretation":"brief explanation","action":"one concrete thing to try tonight"}. Copy measured numbers exactly. Never present a recollection as a measurement.`,
            {
              night: row,
              profile: state.facts.filter(f => f.scope === 'profile').map(({ topic, value }) => ({ topic, value })),
            },
            signal
          )
        );
        stopped(signal);
        if (
          !isObject(answer) ||
          !validText(answer.interpretation, 4000) ||
          !validText(answer.summary, 160) ||
          !validText(answer.action, 180)
        )
          throw new Error('REQUEST_FAILED');
        if (!groundedNight(row, state.language, answer.summary, answer.interpretation, answer.action))
          throw new Error('INVALID_NARRATIVE');
        finish(answer.interpretation, answer.action, answer.summary);
        this.store.setNightFailure(i.id);
        return;
      } catch (error) {
        stopped(signal);
        this.store.setNightFailure(i.id, this.failure(error));
      }
    } else if (state.model?.authMode === 'chatgpt' && state.subscription?.status === 'expired')
      this.store.setNightFailure(i.id, 'AUTH_FAILED');
    stopped(signal);
    finish();
  }
  private async makeReport(p: Record<string, unknown>, method: string, signal: AbortSignal) {
    const state = this.host.state();
    const old = method === 'reportCreate' ? undefined : this.store.sleepReports.get(String(p.id));
    const ids = old?.nightIds ?? p.nightIds;
    if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string'))
      throw new Error('NO_NIGHTS_SELECTED');
    const visible = new Set(state.past?.map(n => n.id));
    const rows =
      this.store
        .desktopSnapshot(state.active?.id, state.language, ids)
        .past?.filter(n => visible.has(n.id))
        .map(n => n.row) ?? [];
    const retry = method === 'reportRetry' && old;
    const facts = retry ? old.facts : reportFacts(rows, ids, state.language);
    const run = this.host.completion();
    let writing;
    if (run) {
      try {
        writing = await writeSleepReport(facts, run, signal);
      } catch (error) {
        stopped(signal);
        this.failure(error);
      }
    }
    stopped(signal);
    const model = !run ? undefined : state.model?.authMode === 'chatgpt' ? 'ChatGPT' : (state.model?.model ?? 'AI');
    this.reportId = this.store.sleepReports.save(facts, writing, model, retry ? old.id : undefined).id;
  }
  private async chat(p: Record<string, unknown>, signal: AbortSignal, report?: SleepReport) {
    const state = this.host.state();
    const owner = report?.id ?? this.active().id;
    const previous = this.store.messages(owner);
    const retry =
      typeof p.messageId === 'string' && previous.find(m => m.id === p.messageId && m.failed && m.role === 'user');
    const text = retry ? retry.text : String(p.text ?? '').trim();
    if (!text || text.length > 20000) throw new Error('INVALID_MESSAGE');
    const message: ChatMessage = { id: retry ? retry.id : randomUUID(), role: 'user', text, failed: true };
    this.store.saveMessage(owner, message);
    this.host.publish();
    try {
      const run = this.host.completion();
      if (!run) throw new Error('MODEL_REQUIRED');
      const response = await run(
        `Answer only the last question, using this ${report ? 'report' : 'night'} and recent dialogue in ${languageName(state.language)}. Keep it short. Separate measurements and recollections. No diagnosis. Never modify data.`,
        {
          context: report ? { facts: writerFacts(report.facts), writing: report.writing } : this.currentRow(),
          history: previous
            .filter(m => !m.failed)
            .slice(-12)
            .map(({ role, text }) => ({ role, text })),
          question: text,
        },
        signal
      );
      stopped(signal);
      if (!response.trim()) throw new Error('REQUEST_FAILED');
      this.store.saveMessage(owner, { ...message, failed: false });
      this.store.saveMessage(owner, { id: randomUUID(), role: 'assistant', text: response });
    } catch (error) {
      stopped(signal);
      this.failure(error);
    }
  }

  async request(method: string, p: Record<string, unknown>, signal: AbortSignal) {
    const state = this.host.state();
    const language = state.language;
    switch (method) {
      case 'startNight': {
        let night = String(p.night ?? currentNight(new Date(), state.candidates));
        if (p.fresh && !p.night) {
          // Adding from Past must leave today's saved answers intact while choosing a target.
          const occupied = new Set(state.investigations.map(investigationNight));
          while (occupied.has(night)) night = addDays(night, -1);
        }
        if (this.pending?.kind === 'night' && this.store.getInvestigation(this.pending.id).night === night)
          this.flush();
        const i = this.store.startNight({ night, feeling: p.feeling as string, text: p.text as string, language });
        this.host.select(i.id);
        break;
      }
      case 'chooseNight': {
        const i = this.store.chooseNight(p.fresh ? undefined : state.active?.id, language, {
          candidateId: p.candidateId as string,
          range: p.range as Interval,
          source: p.source as string,
        });
        this.host.select(i.id);
        this.host.publish();
        await this.question(signal);
        break;
      }
      case 'answerNight': {
        const i = this.active();
        if (!i.night || !i.pendingQuestion || (p.questionId && i.pendingQuestion.id !== p.questionId))
          throw new Error('NO_PENDING_QUESTION');
        this.store.answer(i.id, (p.value ?? null) as FactValue, Boolean(p.skip));
        await this.question(signal);
        break;
      }
      case 'editAnswer': {
        const i = this.store.getInvestigation(String(p.id ?? this.active().id));
        this.store.setFact(i.id, { topic: String(p.topic), scope: 'sleep', value: String(p.value).trim() || null });
        break;
      }
      case 'setProfile':
        this.store.setProfile(String(p.topic), String(p.value ?? ''));
        break;
      case 'nightResult':
        await this.result(signal, true);
        break;
      case 'retryQuestion':
        await this.question(signal, true);
        break;
      case 'checkin': {
        if (!['helped', 'unhelpful', 'later'].includes(String(p.choice))) throw new Error('INVALID_FEEDBACK');
        const id = String(p.reportId);
        if (state.plannedActions?.some(plan => plan.id === id)) {
          this.store.checkPlannedAction(id, p.choice as 'helped' | 'unhelpful' | 'later');
          break;
        }
        if (state.feedback.filter(f => f.reportId === id).at(-1)?.choice !== 'accepted')
          throw new Error('INVALID_FEEDBACK');
        this.store.recordFeedback(id, p.choice as 'helped' | 'unhelpful' | 'later');
        break;
      }
      case 'anotherAction':
      case 'reportAction': {
        const fromReport = method === 'reportAction' ? this.store.sleepReports.get(String(p.id)) : undefined;
        const entry = fromReport?.writing?.next[Number(p.index)];
        if (fromReport && !entry?.tryTonight) throw new Error('INVALID_FEEDBACK');
        const tonight = currentNight(new Date(), state.candidates);
        const target = fromReport && state.past?.find(n => n.id === tonight && n.reportId);
        const r = state.reports.find(r => r.id === (fromReport ? target?.reportId : p.reportId));
        if (entry && (!r || r.status === 'stale')) {
          this.store.planForTonight(tonight, entry.title);
          break;
        }
        if (!r) throw new Error('REPORT_NOT_FOUND');
        if (!entry) this.store.recordFeedback(r.id, 'cannot');
        const updated = this.store.buildReport(r.investigationId, r.aiInterpretation, entry?.title, r.summary);
        if (entry) this.store.recordFeedback(updated.id, 'accepted');
        break;
      }
      case 'deleteNight': {
        const i = this.store.getInvestigation(String(p.id));
        this.schedule({ kind: 'night', id: i.id, label: nightLabel(investigationNight(i), language) });
        break;
      }
      case 'reportDelete': {
        const r = this.store.sleepReports.get(String(p.id));
        this.schedule({ kind: 'report', id: r.id, label: rangeText(r.facts.range, r.language) });
        break;
      }
      case 'undoDelete': {
        const item = this.pending;
        if (!item || item.expires <= Date.now()) {
          this.flush();
          break;
        }
        clearTimeout(this.timer);
        this.pending = undefined;
        if (item.kind === 'report') this.reportId = item.id;
        else this.host.select(item.id);
        break;
      }
      case 'reportOpen':
        this.reportId = this.store.sleepReports.get(String(p.id)).id;
        break;
      case 'reportCreate':
      case 'reportRetry':
      case 'reportRewrite':
        await this.makeReport(p, method, signal);
        break;
      case 'reportAsk':
      case 'retrySend':
      case 'askNight':
        await this.chat(p, signal, p.id ? this.store.sleepReports.get(String(p.id)) : undefined);
        break;
      default:
        throw new Error('UNKNOWN_METHOD');
    }
  }
}
