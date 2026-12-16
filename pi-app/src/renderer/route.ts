import type { AppSnapshot, Language, SleepCandidate } from '../shared/types';
import type { PastNight } from '../shared/night';
import { reportsForEpisode } from '../shared/episode';
import { bestCandidate, currentNight, dateOf, launchDecision, localDate } from '../domain/night';
import type { Strings } from './i18n';

export type Page =
  | 'launch'
  | 'broken'
  | 'today'
  | 'checkin'
  | 'add'
  | 'confirm'
  | 'pick'
  | 'range'
  | 'importing'
  | 'question'
  | 'working'
  | 'night'
  | 'past'
  | 'select'
  | 'writing'
  | 'report'
  | 'settings';
export interface Route {
  page: Page;
  candidate?: SleepCandidate;
  reportId?: string;
  fresh?: boolean;
  failed?: boolean;
  file?: string;
  returnTo?: Route;
  connect?: 'night' | 'report';
}
export type Command = (method: string, params?: Record<string, unknown>) => Promise<AppSnapshot | undefined>;
export interface Screen {
  state: AppSnapshot;
  s: Strings;
  l: Language;
  route: Route;
  go(route: Route): void;
  back(): void;
  run: Command;
  importFile(path?: string): void;
  connect(kind: 'night' | 'report'): void;
}
export function versions(state: AppSnapshot) {
  return reportsForEpisode(state.reports, state.active).sort(
    (a, b) => b.revision - a.revision || b.createdAt.localeCompare(a.createdAt)
  );
}
export function recordRoute(state: AppSnapshot, now: Date | string, fresh = false): Route {
  const night = (!fresh && state.active?.night) || currentNight(now, state.candidates);
  const candidate = bestCandidate(state.candidates, night);
  return candidate ? { page: 'confirm', candidate, fresh } : { page: 'add', fresh };
}
export function stepRoute(state: AppSnapshot, now: Date | string): Route {
  if (state.active?.step === 'record') return recordRoute(state, now);
  if (state.question) return { page: 'question' };
  if (versions(state).length) return { page: 'night' };
  return state.active ? { page: 'question' } : { page: 'today' };
}
export function initialRoute(state: AppSnapshot, now: Date | string): Route {
  const launch = launchDecision(state, now);
  switch (launch.page) {
    case 'broken':
      return { page: 'broken' };
    case 'checkin':
      return { page: 'checkin', reportId: launch.report.id };
    case 'night':
      return { page: 'night' };
    case 'resume':
      return stepRoute(state, now);
    default:
      return { page: 'today' };
  }
}
export function showCalendar(state: AppSnapshot) {
  return !!(
    state.past?.length ||
    state.sleepReports?.length ||
    state.investigations.length ||
    state.candidates.length
  );
}
export type Period = 'last7' | 'last30' | 'thisMonth';
export function selectPeriod(nights: PastNight[], period: Period, now = new Date()) {
  const main = nights.filter(n => n.scope !== 'nap');
  const items =
    period === 'thisMonth'
      ? main.filter(n => dateOf(n.id).slice(0, 7) === localDate(now).slice(0, 7))
      : main.slice(0, period === 'last7' ? 7 : 30);
  return items.map(n => n.id);
}
export function afterCommand(method: string, state: AppSnapshot, route: Route, now: Date | string): Route {
  switch (method) {
    case 'resetData':
    case 'restoreBackup':
      return initialRoute(state, now);
    case 'checkin':
    case 'deleteNight':
      return { page: 'today' };
    case 'startNight':
      return recordRoute(state, now);
    case 'chooseNight':
    case 'answerNight':
    case 'retryQuestion':
    case 'select':
      return stepRoute(state, now);
    case 'nightResult':
      return { page: 'night' };
    case 'reportCreate':
    case 'reportOpen':
    case 'reportRewrite':
    case 'reportRetry':
      return { page: 'report', reportId: state.openReportId };
    case 'reportDelete':
      return { page: 'past' };
    case 'import':
      return route.returnTo?.page === 'settings' ? route.returnTo : recordRoute(state, now, !!route.fresh);
    default:
      return route;
  }
}
