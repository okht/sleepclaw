import React, { useState } from 'react';
import {
  addDays,
  candidateNight,
  currentNight,
  duration,
  formatDuration,
  matchingSources,
  nightLabel,
} from '../../domain/night';
import type { NightRow } from '../../shared/night';
import { msg } from '../i18n';
import { Icon } from '../components/Icon';
import { Field, IconButton, Num, Pill, Segmented, StaleBanner, TextButton, Toolbar } from '../components/ui';
import { rowTime, Strip } from '../components/Strip';
import type { Screen } from '../route';

export function DropOverlay({ label }: { label: string }) {
  return (
    <div className="drop" role="status" aria-label={label}>
      <div>
        <Icon name="tray-down" size={48} />
      </div>
    </div>
  );
}
export function Importing({ route, s, back, progress }: Screen & { progress: number }) {
  return (
    <main className="page importing">
      <div className="toolbar">
        <IconButton label={s.record.cancelImport} icon="close" onClick={back} />
      </div>
      <div role="status">
        <p>{msg(s.record.reading, { file: route.file ?? '' })}</p>
        <Num value={progress.toLocaleString()} size="hero" unit={s.format.unitRecords} />
        <div className="loader" />
      </div>
    </main>
  );
}

export function AddRecord({ state, s, l, route, back, go, run, importFile }: Screen) {
  const [help, setHelp] = useState(false);
  const latest = !route.failed && (state.candidates.find(c => c.row?.scope !== 'nap') ?? state.candidates[0]);
  const t = s.record;
  return (
    <main className="page add-record">
      <Toolbar back={back} label={s.app.back}>
        <IconButton
          icon="question"
          className={help ? 'on' : ''}
          label={t.howTo}
          aria-expanded={help}
          onClick={() => setHelp(!help)}
        />
      </Toolbar>
      <div className="add-content">
        <h1 className="t-page">{(latest ? t.importNew : t.add).replace('Apple Health', 'Apple\u00a0Health')}</h1>
        {route.failed && <StaleBanner text={t.noSleepInFile} />}
        {latest && (
          <p className="record-until">{msg(t.recordsUntil, { night: nightLabel(candidateNight(latest), l) })}</p>
        )}
        <div className="actions">
          <Pill onClick={() => importFile()}>{route.failed ? t.otherFile : t.import}</Pill>
          {latest && (
            <TextButton onClick={() => go({ page: 'pick', returnTo: route, fresh: route.fresh })}>
              {t.change}
            </TextButton>
          )}
          <TextButton onClick={() => (route.fresh || !state.active ? go({ page: 'today' }) : run('chooseNight'))}>
            {t.notNow}
          </TextButton>
        </div>
        {help && (
          <ol className="instructions">
            {[t.howTo1, t.howTo2, t.howTo3].map(line => (
              <li key={line}>{line}</li>
            ))}
          </ol>
        )}
      </div>
    </main>
  );
}

function description(row: NightRow, { s, l }: Pick<Screen, 's' | 'l'>) {
  const duration = formatDuration(row.asleep ?? row.inBed ?? 0, l);
  return msg(row.asleep == null ? s.record.pickInBed : s.record.pickLine, { range: rowTime(row), duration });
}
export function Confirm(props: Screen) {
  const { route, back, s, l, go, run } = props;
  const c = route.candidate,
    row = c?.row;
  if (!c || !row) return <AddRecord {...props} />;
  return (
    <main className="page">
      <Toolbar back={back} label={s.app.back} />
      <div className="confirm">
        <h1 className="t-page">{s.record.isThisNight}</h1>
        <Strip row={row} />
        <div className="ends ch-axis">
          <span>{row.bed}</span>
          <span>{row.wake}</span>
        </div>
        <p>
          {nightLabel(row.id, l, row.scope === 'nap' ? 'nap' : 'night')}
          <br />
          {row.asleep != null
            ? msg(s.record.sourceLine, { source: c.source, duration: formatDuration(row.asleep, l) })
            : c.source + ' ' + s.stage.inBed + ' ' + formatDuration(row.inBed!, l)}
        </p>
        <div className="actions">
          <Pill onClick={() => run('chooseNight', { candidateId: c.id, fresh: route.fresh })}>{s.record.yes}</Pill>
          <TextButton onClick={() => go({ page: 'pick', returnTo: route, candidate: c, fresh: route.fresh })}>
            {s.record.change}
          </TextButton>
        </div>
      </div>
    </main>
  );
}
export function PickSleep(props: Screen) {
  const { s, l, back, state, route, go, run } = props;
  const current = route.candidate?.id ?? state.past?.find(n => n.investigationId === state.active?.id)?.candidateId;
  const candidates = state.candidates;
  const sources = new Map<string, Set<string>>();
  for (const c of candidates) {
    const id = candidateNight(c);
    if (!sources.has(id)) sources.set(id, new Set());
    sources.get(id)!.add(c.source);
  }
  return (
    <main className="page pick">
      <Toolbar back={back} label={s.app.back} />
      <h1 className="t-page">{s.record.pick}</h1>
      <div className="candidates">
        {candidates.map(c => {
          if (!c.row) return null;
          const row = c.row,
            selected = current === c.id;
          const multiple = (sources.get(row.id)?.size ?? 0) > 1;
          return (
            <button
              type="button"
              className={selected ? 'chosen' : ''}
              key={c.id}
              aria-pressed={selected}
              onClick={() => run('chooseNight', { candidateId: c.id, fresh: route.fresh })}
            >
              <span className="flex">
                <span className="em">{nightLabel(row.id, l, row.scope === 'nap' ? 'nap' : 'night')}</span>
                {multiple && <span className="lt-label">{c.source}</span>}
                {selected && <Icon name="check" />}
              </span>
              <span className="sub">{description(row, props)}</span>
              <span className="candidate-strip" style={{ width: Math.min(100, (duration(c) / 600) * 100) + '%' }}>
                <Strip row={row} />
              </span>
            </button>
          );
        })}
      </div>
      <div className="pick-foot">
        <IconButton
          icon="plus"
          label={s.record.custom}
          onClick={() => go({ page: 'range', returnTo: route, fresh: route.fresh })}
        />
        <TextButton onClick={() => (route.fresh || !state.active ? go({ page: 'today' }) : run('chooseNight'))}>
          {s.record.noRecord}
        </TextButton>
      </div>
    </main>
  );
}
export function CustomRange({ back, state, s, route, run }: Screen) {
  const c = route.returnTo?.candidate;
  const night = (c?.row?.id ?? state.active?.night ?? currentNight(new Date(), state.candidates)).slice(0, 10);
  const [start, setStart] = useState(c?.start.slice(0, 16) ?? night + 'T23:00');
  const [end, setEnd] = useState(c?.end.slice(0, 16) ?? addDays(night, 1) + 'T07:00');
  const matches = matchingSources({ start, end }, state.candidates);
  const sources = [...matches.keys()];
  const [source, setSource] = useState(c?.source ?? '');
  const selected = sources.includes(source) ? source : sources[0];
  const range = matches.get(selected) ?? { start, end };
  const minutes = (Date.parse(range.end) - Date.parse(range.start)) / 60000;
  return (
    <main className="page range">
      <Toolbar back={back} label={s.app.back} />
      <h1 className="t-page">{s.record.custom}</h1>
      <form
        onSubmit={e => {
          e.preventDefault();
          void run('chooseNight', { range, source: selected, fresh: route.fresh });
        }}
      >
        <label>
          <span className="lt-label">{s.record.start}</span>
          <Field required type="datetime-local" value={start} onChange={e => setStart(e.target.value)} />
        </label>
        <label>
          <span className="lt-label">{s.record.end}</span>
          <Field required type="datetime-local" value={end} onChange={e => setEnd(e.target.value)} />
        </label>
        {sources.length > 1 && (
          <Segmented
            value={selected}
            label={s.record.source}
            items={sources.map(id => ({ id, label: id }))}
            change={setSource}
          />
        )}
        <IconButton
          type="submit"
          label={s.app.use}
          icon="check"
          primary
          disabled={!(minutes > 0 && minutes <= 1440)}
        />
      </form>
    </main>
  );
}
