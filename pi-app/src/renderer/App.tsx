import React, { useEffect, useRef, useState } from 'react';
import type { AppSnapshot, DesktopBridge } from '../shared/types';
import { launchDecision } from '../domain/night';
import { copy, i18n, msg } from './i18n';
import {
  afterCommand,
  initialRoute,
  recordRoute,
  showCalendar,
  type Command,
  type Route,
  type Screen,
} from './route';
import { IconButton, Toast, type ToastData } from './components/ui';
import { Broken, Launch, Question, Today, Working } from './screens/Today';
import { AddRecord, Confirm, CustomRange, DropOverlay, Importing, PickSleep } from './screens/Records';
import { Night } from './screens/Night';
import { Past, Writing } from './screens/Past';
import { Settings } from './screens/Settings';
import { ReportPage } from './screens/Report';
import { PrintWindow } from './ReportPrint';

export function Header({ screen, home, settings }: { screen: Screen; home: () => void; settings: () => void }) {
  const { state, s, l, route, go } = screen;
  const today = l === 'zh' ? 'SleepClaw 今天' : 'SleepClaw Today';
  return (
    <header className="topbar">
      <button type="button" className="brand" aria-label={today} title={today} onClick={home}>
        <img
          src={new URL('../../../assets/sleepclaw-lockup.svg', import.meta.url).href}
          alt=""
          width="96"
          height="23"
        />
      </button>
      <nav className="tools">
        {showCalendar(state) && (
          <IconButton
            icon="calendar"
            label={s.app.past}
            className={route.page === 'past' ? 'on' : ''}
            onClick={() => go({ page: 'past' })}
          />
        )}
        <IconButton
          icon="settings"
          label={s.app.settings}
          className={route.page === 'settings' ? 'on' : ''}
          onClick={settings}
        />
      </nav>
    </header>
  );
}
function errorCode(error: unknown) {
  return (error instanceof Error ? error.message : String(error)).match(/([A-Z_]{3,})$/)?.[1] ?? 'REQUEST_FAILED';
}

export function Desktop({ bridge }: { bridge: DesktopBridge }) {
  const [state, setState] = useState<AppSnapshot>();
  const [route, setRoute] = useState<Route>({ page: 'launch' });
  const [selected, setSelected] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string>();
  const [toast, setToast] = useState<ToastData>();
  const [dropping, setDropping] = useState(false);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const scroll = useRef<HTMLDivElement>(null);
  const depth = useRef(0);
  const active = useRef(false);
  const l = state?.language ?? 'zh',
    s = copy[l];
  const theme =
    !state?.appearance || state.appearance === 'system' ? (systemDark ? 'dark' : 'light') : state.appearance;
  const get = (method: string, params?: Record<string, unknown>) =>
    bridge.request(method, params) as Promise<AppSnapshot>;
  useEffect(() => {
    let live = true;
    const off = bridge.onEvent(event => {
      if (!live) return;
      if (event.type === 'state') setState(event.state);
      if (event.type === 'progress') setProgress(Number(event.message.match(/\d+/)?.[0] ?? 0));
      if (event.type === 'error') setError(event.code);
    });
    void get('state')
      .then(data => {
        if (live) {
          setState(data);
          setRoute(initialRoute(data, new Date()));
        }
      })
      .catch(() => {
        if (live) setError('NOT_READY');
      });
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const changed = () => setSystemDark(mq.matches);
    mq.addEventListener('change', changed);
    return () => {
      live = false;
      off();
      mq.removeEventListener('change', changed);
    };
  }, [bridge]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = l === 'zh' ? 'zh-CN' : 'en';
    void i18n.changeLanguage(l);
    void bridge.request('windowTheme', { theme }).catch(() => {});
  }, [l, theme, bridge]);
  useEffect(() => {
    scroll.current?.scrollTo(0, 0);
  }, [route.page, route.reportId, state?.question?.id]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(undefined), 6500);
    return () => window.clearTimeout(timer);
  }, [toast]);
  function go(next: Route) {
    if (state?.busy) return;
    setError(undefined);
    setToast(undefined);
    setRoute(next);
  }
  const run: Command = async (method, params = {}) => {
    if (!state) return;
    const immediate = ['cancel', 'submitSubscriptionCode', 'openSubscriptionLogin'].includes(method);
    if (active.current && !immediate) return;
    if (!immediate) active.current = true;
    setError(undefined);
    const isWriting = ['reportCreate', 'reportRetry', 'reportRewrite'].includes(method);
    const asking =
      method === 'chooseNight' ||
      method === 'retryQuestion' ||
      (method === 'answerNight' && !state.active?.aiFailure);
    const calculating = method === 'nightResult' || asking;
    if (state.configured && isWriting) {
      if (method !== 'reportCreate') setSelected(state.sleepReports?.find(r => r.id === params.id)?.nightIds ?? []);
      setRoute({ page: 'writing', returnTo: route });
    } else if (state.configured && calculating) setRoute({ page: 'working', returnTo: route });
    try {
      const next = await get(method, params);
      setState(next);
      if (immediate) return next;
      if (method === 'undoDelete') {
        setRoute(state.undo?.kind === 'report' ? { page: 'report', reportId: next.openReportId } : { page: 'night' });
      } else if (method === 'reportAction') setToast({ text: s.night.saved });
      else {
        const dest = afterCommand(method, next, route, new Date());
        if (dest !== route) setRoute(dest);
      }
      return next;
    } catch (error) {
      const code = errorCode(error);
      setError(code);
      if (isWriting) setRoute({ page: 'select' });
      else if (asking && code === 'CANCELLED') {
        // Answers are committed before the optional model turn. Cancel leaves the
        // next local question available, without asking for the same answer again.
        const resumed = await get('state').catch(() => undefined);
        if (resumed) setState(resumed);
        setRoute(resumed?.active?.step === 'questions' ? { page: 'question' } : route);
      } else if (calculating) setRoute(route);
      if (
        !['CANCELLED', 'IMPORT_CANCELLED'].includes(code) &&
        !['configure', 'loginSubscription', 'submitSubscriptionCode'].includes(method)
      ) {
        setToast({
          text:
            s.error[code as keyof typeof s.error] ??
            (l === 'zh' ? '没能完成，请重试' : 'Couldn’t finish. Try again.'),
        });
      }
      return undefined;
    } finally {
      if (!immediate) active.current = false;
    }
  };
  async function home() {
    if (!state || state.busy) return;
    let current = state;
    const decision = launchDecision(current, new Date());
    if ('id' in decision && decision.id !== current.active?.id) {
      current = await get('select', { id: decision.id });
      setState(current);
    }
    go(initialRoute(current, new Date()));
  }
  function back() {
    if (!state) return;
    if (route.page === 'settings' && state.busy) {
      void run('cancel');
      return;
    }
    if (['working', 'writing', 'importing'].includes(route.page)) {
      void run('cancel');
      return;
    }
    if (route.page === 'settings' && route.connect && state.configured) {
      if (route.connect === 'night') void run('nightResult');
      else void run('reportRetry', { id: route.returnTo?.reportId });
      return;
    }
    if (route.returnTo) {
      go(route.returnTo);
      return;
    }
    if (route.page === 'question') {
      go(recordRoute(state, new Date()));
      return;
    }
    go({ page: 'today' });
  }
  async function importFile(path?: string) {
    if (!state || active.current) return;
    const file = path ?? (await bridge.chooseFile());
    if (file == null) return;
    const fresh =
      !!route.fresh || !state.active?.night || !['add', 'confirm', 'question', 'pick', 'range'].includes(route.page);
    const loading: Route = { page: 'importing', file: file.split(/[\\/]/).at(-1), returnTo: route, fresh };
    setProgress(0);
    setRoute(loading);
    active.current = true;
    try {
      const next = await get('import', { path: file });
      setState(next);
      setRoute(afterCommand('import', next, loading, new Date()));
    } catch (e) {
      const cancelled = ['IMPORT_CANCELLED', 'CANCELLED'].includes(errorCode(e));
      setRoute(
        cancelled && route.page === 'settings'
          ? route
          : { page: 'add', failed: !cancelled, fresh, returnTo: route.page === 'settings' ? route : undefined }
      );
    } finally {
      active.current = false;
    }
  }
  async function save() {
    if (!route.reportId) return;
    const result = await bridge.exportReport?.(route.reportId).catch(() => undefined);
    if (result?.status === 'cancelled') return;
    setToast(
      result?.status === 'saved'
        ? {
            text: msg(s.report.savedTo, { folder: result.folder }),
            icon: 'external',
            label: s.app.open,
            action: () => void bridge.request('openExport'),
          }
        : { text: s.report.notSaved, icon: 'refresh', label: s.app.retry, action: save }
    );
  }
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[role="menu"]')) return;
      if (dropping) setDropping(false);
      else if (route.page === 'select' || route.page === 'report') go({ page: 'past' });
      else if (!['night', 'today', 'launch', 'checkin', 'broken', 'past'].includes(route.page)) back();
      else if (route.page === 'past') void home();
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  });
  if (!state || route.page === 'launch')
    return (
      <div className="app">
        {error ? (
          <main className="center">
            <button className="pill" onClick={() => location.reload()}>
              {s.app.retry}
            </button>
          </main>
        ) : (
          <Launch />
        )}
      </div>
    );
  const screen: Screen = {
    state,
    s,
    l,
    route,
    go,
    back,
    run,
    importFile,
    connect: kind => go({ page: 'settings', connect: kind, returnTo: route }),
  };
  const report = state.sleepReports?.find(r => r.id === route.reportId);
  const selectedRows = (state.past ?? [])
    .filter(item => selected.includes(item.id))
    .map(n => n.row)
    .reverse();
  const chooseOne = (id: string) => {
    setSelected([id]);
    go({ page: 'select' });
  };
  const undo = state.undo;
  const page = () => {
    switch (route.page) {
      case 'broken':
        return <Broken {...screen} />;
      case 'today':
      case 'checkin':
        return <Today {...screen} key={route.page} />;
      case 'add':
        return <AddRecord {...screen} />;
      case 'confirm':
        return <Confirm {...screen} />;
      case 'pick':
        return <PickSleep {...screen} />;
      case 'range':
        return <CustomRange {...screen} />;
      case 'importing':
        return <Importing {...screen} progress={progress} />;
      case 'question':
        return <Question key={state.question?.id} {...screen} />;
      case 'working':
        return <Working {...screen} />;
      case 'night':
        return <Night key={state.active?.id} {...screen} selectNight={chooseOne} />;
      case 'past':
      case 'select':
        return <Past {...screen} selected={selected} setSelected={setSelected} />;
      case 'writing':
        return <Writing {...screen} rows={selectedRows} />;
      case 'report':
        return report && <ReportPage screen={screen} report={report} save={save} />;
      case 'settings':
        return <Settings {...screen} error={error} />;
    }
  };
  const fileDrag = (e: React.DragEvent) => e.dataTransfer.types.includes('Files') && !state.recovery && !state.busy;
  return (
    <div
      className="app"
      lang={l}
      data-theme={theme}
      data-page={route.page}
      onDragEnter={e => {
        if (fileDrag(e)) {
          e.preventDefault();
          depth.current++;
          setDropping(true);
        }
      }}
      onDragOver={e => {
        e.preventDefault();
        if (fileDrag(e)) e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setDropping(false);
      }}
      onDrop={e => {
        e.preventDefault();
        depth.current = 0;
        setDropping(false);
        if (!fileDrag(e)) return;
        const file = e.dataTransfer.files[0];
        if (file) void importFile(bridge.filePath?.(file) ?? '');
        else go({ page: 'add', failed: true, fresh: true });
      }}
    >
      {route.page !== 'broken' && (
        <Header
          screen={screen}
          home={home}
          settings={() => (route.page === 'settings' ? back() : go({ page: 'settings', returnTo: route }))}
        />
      )}
      <div className="viewport" ref={scroll} aria-busy={state.busy}>
        {page()}
      </div>
      {dropping && <DropOverlay label={s.record.dropToImport} />}
      {undo ? (
        <Toast
          text={msg(s.night.deleted, { night: undo.label })}
          icon="undo"
          label={s.app.undo}
          action={() => run('undoDelete')}
        />
      ) : (
        toast && <Toast {...toast} />
      )}
    </div>
  );
}
export function App() {
  const id = location.hash.match(/^#print\/([a-zA-Z0-9-]+)$/)?.[1];
  return id ? <PrintWindow id={id} /> : <Desktop bridge={window.sleepclaw} />;
}
