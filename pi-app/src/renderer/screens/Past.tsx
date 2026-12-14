import React, { useEffect, useState } from 'react';
import { dateParts, nightLabel } from '../../domain/night';
import { dayText, feelingText, nightsText, rangeText } from '../../domain/report-format';
import type { NightRow, PastNight } from '../../shared/night';
import type { Language } from '../../shared/types';
import { Icon } from '../components/Icon';
import { Chip, Duration, IconButton, Owl, Pill } from '../components/ui';
import { Strip, StripAxis } from '../components/Strip';
import { msg } from '../i18n';
import { selectPeriod, type Period, type Screen } from '../route';

export function Bands({
  rows,
  l,
  progress,
  mini,
  print,
}: {
  rows: NightRow[];
  l: Language;
  progress?: number;
  mini?: boolean;
  print?: boolean;
}) {
  if (!rows.some(n => n.range)) return null;
  const compact = rows.length > 12 || progress != null;
  return (
    <div className={'bands' + (mini ? ' mini' : '') + (compact ? ' compressed' : '')} data-theme="dark">
      {rows.map((n, i) => (
        <div className="band" key={n.id} style={{ opacity: progress != null && i >= progress ? 0.18 : 1 }}>
          {!mini && (
            <span className="ch-axis">
              {l === 'zh' ? '周' : ''}
              {dateParts(n.id, l).weekday}
            </span>
          )}
          <Strip row={n} height={mini ? 4 : compact ? 8 : print ? 16 : 12} axis={[240, 840]} />
        </div>
      ))}
      {!mini && progress == null && (
        <div className="band-axis ch-axis">
          {['22:00', '00:00', '02:00', '04:00', '06:00', '08:00'].map(t => (
            <span key={t}>{t}</span>
          ))}
        </div>
      )}
    </div>
  );
}
export function Writing({ s, l, back, rows }: Screen & { rows: NightRow[] }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (step >= rows.length) return;
    const timeout = setTimeout(() => setStep(step + 1), Math.min(650, 4000 / rows.length));
    return () => clearTimeout(timeout);
  }, [step, rows.length]);
  return (
    <main className="center waiting">
      <Owl size={48} />
      <Bands rows={rows} l={l} progress={step + 1} />
      <p role="status">
        {step < rows.length ? msg(s.writing.looking, { night: nightLabel(rows[step].id, l) }) : s.writing.writing}
      </p>
      <IconButton icon="close" label={s.app.cancel} onClick={back} />
    </main>
  );
}
interface ListProps extends Screen {
  selected: string[];
  setSelected: (ids: string[]) => void;
}
function NightList({
  screen,
  selecting,
  choose,
}: {
  screen: ListProps;
  selecting: boolean;
  choose: (item: PastNight) => void;
}) {
  const { state, s, l, selected } = screen;
  const groups = new Map<string, PastNight[]>();
  for (const n of state.past ?? []) {
    const key = n.id.slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(n);
  }
  return (
    <>
      {[...groups].map(([key, items]) => (
        <section className="month" key={key}>
          <div className="lt-label">
            {dateParts(items[0].id, l).monthLong}
            {key.slice(0, 4) !== String(new Date().getFullYear()) && ' ' + key.slice(0, 4)}
          </div>
          <StripAxis />
          <div className="rows">
            {items.map(item => {
              const { row, id } = item,
                checked = selected.includes(id);
              const tried = row.tried;
              return (
                <button
                  type="button"
                  key={id}
                  onClick={() => choose(item)}
                  className={'night-row' + (item.reportId ? '' : ' unseen')}
                  role={selecting ? 'checkbox' : undefined}
                  aria-checked={selecting ? checked : undefined}
                >
                  {selecting && (
                    <span className={'box' + (checked ? ' checked' : '')}>
                      {checked && <Icon name="check" size={16} />}
                    </span>
                  )}
                  <span className="entry">
                    <span className="flex">
                      <span className="em">{nightLabel(id, l, item.scope === 'nap' ? 'nap' : 'night')}</span>
                      <span className="you">{feelingText(row, l)}</span>
                    </span>
                    {row.range && <Strip row={row} axis={[120, 960]} />}
                    <span className="entry-info">
                      {row.asleep != null ? (
                        <Duration minutes={row.asleep} l={l} size="table" />
                      ) : row.inBed != null ? (
                        <>
                          <span className="lt-label">{s.metric.inBed}</span>
                          <Duration minutes={row.inBed} l={l} size="table" />
                        </>
                      ) : row.recalledSleep ? (
                        <span className="you">{row.recalledSleep}</span>
                      ) : null}
                      {tried && (
                        <span className="lt-label tried">
                          {tried.checkin === 'helped' && <Icon name="check" size={14} />}
                          {tried.action}
                          {tried.checkin === 'helped' && (l === 'zh' ? '有用' : ' helped')}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
export function Past(screen: ListProps) {
  const { state, s, l, go, run, selected, setSelected, route } = screen;
  const all = state.past ?? [];
  const [activePeriod, setPeriod] = useState<Period | undefined>(
    route.page === 'select' && (all.length === 1 || selected.length > 1) ? 'last7' : undefined
  );
  const selecting = route.page === 'select';
  function choose(item: PastNight) {
    if (selecting) {
      setPeriod(undefined);
      setSelected(selected.includes(item.id) ? selected.filter(n => n !== item.id) : [...selected, item.id]);
    } else if (item.investigationId) void run('select', { id: item.investigationId });
    else
      go({
        page: 'confirm',
        candidate: state.candidates.find(c => c.id === item.candidateId),
        returnTo: route,
        fresh: true,
      });
  }
  return (
    <main className={'page past' + (selecting ? ' selecting' : '')}>
      <div className="page-title">
        <h1 className="t-page">{selecting ? s.select.title : s.past.title}</h1>
        {selecting ? (
          <IconButton icon="close" label={s.app.cancel} onClick={() => go({ page: 'past' })} />
        ) : (
          <div className="tools">
            {!!all.length && (
              <IconButton
                icon="report"
                label={s.past.makeReport}
                onClick={() => {
                  setPeriod('last7');
                  setSelected(selectPeriod(all, 'last7'));
                  go({ page: 'select' });
                }}
              />
            )}
            <IconButton icon="plus" label={s.past.addNight} onClick={() => go({ page: 'today', fresh: true })} />
          </div>
        )}
      </div>
      {selecting ? (
        <div className="chips">
          {(['last7', 'last30', 'thisMonth'] as const).map(period => {
            const ids = selectPeriod(all, period);
            const on =
              activePeriod === period &&
              ids.length > 0 &&
              ids.length === selected.length &&
              ids.every(id => selected.includes(id));
            return (
              <Chip
                key={period}
                className={on ? 'on' : ''}
                aria-pressed={on}
                onClick={() => {
                  setPeriod(period);
                  setSelected(ids);
                }}
              >
                {s.select[period]}
              </Chip>
            );
          })}
        </div>
      ) : (
        !!state.sleepReports?.length && (
          <div className="report-list">
            <span className="lt-label">{s.past.reports}</span>
            <div className="rows">
              {state.sleepReports.map(r => (
                <button type="button" key={r.id} onClick={() => run('reportOpen', { id: r.id })}>
                  <Bands rows={r.facts.nights.slice(0, 7)} l={l} mini />
                  <span>
                    <span className="em">{rangeText(r.facts.range, l)}</span>
                    <span className="lt-label">
                      {msg(s.past.reportMeta, {
                        nights: nightsText(r.nightIds.length, l),
                        date: dayText(r.createdAt, l),
                      })}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )
      )}
      <NightList screen={screen} selecting={selecting} choose={choose} />
      {selecting && (
        <div className="selection-bar">
          <div className="flex">
            <span className="em">{nightsText(selected.length, l)}</span>
            <Pill disabled={!selected.length} onClick={() => run('reportCreate', { nightIds: selected })}>
              {s.select.create}
            </Pill>
          </div>
        </div>
      )}
    </main>
  );
}
