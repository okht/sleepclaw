import React from 'react';
import type { NightRow, ReportFacts, SleepReport } from '../../shared/night';
import {
  averageFields,
  dayText,
  feelingText,
  metricText,
  nightsText,
  provenance,
  rangeText,
  saidDetails,
  singleFields,
  timingFields,
  triedRows,
} from '../../domain/report-format';
import { formatDuration, nightLabel } from '../../domain/night';
import { copy, msg } from '../i18n';
import {
  Duration,
  IconButton,
  Menu,
  MenuItem,
  Section,
  Spark,
  StaleBanner,
  StatusLine,
  TextButton,
  Toolbar,
} from '../components/ui';
import { bodyFields, Metrics, Said, type Edit } from '../components/Evidence';
import { Delta, FeelingPlot, Heart, StageBreakdown, WeekChart } from '../components/ReportCharts';
import { StageChart, Legend } from '../components/StageChart';
import { Strip, rowTime } from '../components/Strip';
import { Chat } from '../components/Chat';
import { Bands } from './Past';
import type { Screen } from '../route';

export function Cover({ facts: f, print }: { facts: ReportFacts; print?: boolean }) {
  const l = f.language,
    s = copy[l],
    n = f.nights[0],
    single = f.nights.length === 1;
  return (
    <section className="cover" data-theme="dark">
      <div className="lt-label">{s.report.title}</div>
      <div className="cover-heading">
        <h1 className="t-page">{single ? n.label : rangeText(f.range, l)}</h1>
        <span>{single ? rowTime(n) : nightsText(f.nights.length, l)}</span>
      </div>
      {single ? <StageChart row={n} l={l} compact /> : <Bands rows={f.nights} l={l} print={print} />}
    </section>
  );
}
export function Conclusions({ report: r }: { report: SleepReport }) {
  const { writing: w, facts: f, language: l } = r;
  if (!w) return null;
  return (
    <>
      <div className="conclusion">
        <h2 className="t-page">
          {w.headline}
          <Spark />
        </h2>
        <p>{w.subline}</p>
      </div>
      <Section title={copy[l].report.three} ai className="findings">
        <div className="findings-grid">
          {w.findings.map((item, i) => {
            const c = f.comparisons.find(c => c.id === item.comparison);
            const max = Math.max(1, ...(c?.groups.map(g => g.value) ?? []));
            return (
              <article key={i}>
                <div className="finding-title">
                  <span className="lt-label">{i + 1}</span>
                  <h3 className="lt-card-title">{item.title}</h3>
                </div>
                <p>{item.text}</p>
                {item.focus && (
                  <div className="focus">
                    <Strip row={f.nights[0]} focus={item.focus} />
                    <span className="lt-label">
                      {item.focus.start} – {item.focus.end}
                    </span>
                  </div>
                )}
                {c && (
                  <div className="comparison">
                    {c.groups.map((g, j) => (
                      <div key={j}>
                        <span className="lt-label">{g.label}</span>
                        <svg
                          viewBox="0 0 100 8"
                          height={8}
                          width="100%"
                          preserveAspectRatio="none"
                          role="img"
                          aria-label={g.label + ' ' + formatDuration(g.value, l)}
                        >
                          <rect
                            height={8}
                            width={(g.value / max) * 100}
                            rx={3}
                            fill={j ? 'var(--stage-rem)' : 'var(--stage-core)'}
                          />
                        </svg>
                        <Duration minutes={g.value} l={l} size="small" />
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </Section>
    </>
  );
}
export function Averages({ facts: f }: { facts: ReportFacts }) {
  const l = f.language,
    s = copy[l],
    a = f.averages;
  if (!a.nightsWithTimes) return null;
  return (
    <Section className="average-section">
      <div className="flex">
        <h2 className="t-h3">{s.report.averages}</h2>
        {f.previous && <span className="lt-label">{msg(s.report.previous, { count: f.previous.count })}</span>}
      </div>
      <div className="metrics">
        {averageFields
          .filter(k => metricText(a, k, l))
          .map(k => (
            <div key={k}>
              <span className="lt-label">{s.metric[k]}</span>
              <div>
                {k === 'bed' || k === 'wake' ? (
                  <span className="n-metric">{metricText(a, k, l)}</span>
                ) : (
                  <Duration minutes={a[k]!} l={l} />
                )}
                <Delta value={f.delta?.[k]} l={l} />
              </div>
            </div>
          ))}
      </div>
    </Section>
  );
}
export function Tried({ facts: f }: { facts: ReportFacts }) {
  const rows = triedRows(f),
    t = copy[f.language].report;
  if (!rows.length) return null;
  return (
    <Section title={t.tried} className="trials">
      <table className="rt">
        <thead>
          <tr>
            {[t.colAction, t.colTried, t.colNextDay, t.colCheckin].map(k => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.action}>
              <td>{r.action}</td>
              <td>{r.dates}</td>
              <td className="you">{r.feelings}</td>
              <td className="you">{r.outcome}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}
export function Next({ report: r, save }: { report: SleepReport; save?: (i: number) => void }) {
  const t = copy[r.language].report;
  if (!r.writing?.next.length) return null;
  return (
    <Section title={t.next} ai className="next">
      {r.writing.next.map((item, i) => (
        <div className="flex" key={i}>
          <div>
            <h3 className="lt-card-title">{item.title}</h3>
            {item.reason && <p>{item.reason}</p>}
          </div>
          {item.tryTonight && save && <IconButton icon="plus" label={t.tryTonight} onClick={() => save(i)} />}
        </div>
      ))}
    </Section>
  );
}
export function Diary({
  facts: f,
  print,
  rows = f.nights,
}: {
  facts: ReportFacts;
  print?: boolean;
  rows?: NightRow[];
}) {
  const l = f.language,
    s = copy[l],
    t = s.report,
    m = s.metric;
  if (!f.averages.nightsWithTimes)
    return (
      <Section title={t.diary} className="diary self-reported">
        <table className="rt">
          <thead>
            <tr>
              <th>{t.colDate}</th>
              <th>{t.colFeeling}</th>
              <th>{t.colSaid}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(n => (
              <tr key={n.id}>
                <td>{nightLabel(n.id, l, 'short')}</td>
                <td className="you">{feelingText(n, l)}</td>
                <td className="you">{saidDetails(n, l)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    );
  const labels = print
    ? [
        t.colDate,
        m.bed,
        m.onset,
        m.wake,
        m.inBed,
        m.asleep,
        m.waso,
        m.deep,
        m.heartRate,
        t.colFeeling,
        t.colSaid,
        t.colTriedShort,
      ]
    : [t.colDate, m.bed, m.wake, m.asleep, m.awake + (l === 'zh' ? '（分）' : ' (min)'), t.colFeeling];
  return (
    <Section title={t.diary} className="diary">
      <table className="rt">
        <thead>
          <tr>
            {labels.map(k => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(n => {
            const duration = (m?: number) =>
              m != null ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : '';
            if (print)
              return (
                <tr key={n.id}>
                  <td>{dayText(n.id, l)}</td>
                  <td>{n.bed}</td>
                  <td>{n.onset}</td>
                  <td>{n.wake}</td>
                  <td>{duration(n.inBed)}</td>
                  <td>{duration(n.asleep) || <span className="you">{n.recalledSleep}</span>}</td>
                  <td>{n.waso}</td>
                  <td>{n.deep}</td>
                  <td>{n.heartRateAvg}</td>
                  <td className="you">{feelingText(n, l)}</td>
                  <td className="you">
                    {n.said
                      .filter(a => !['recovery', 'feelingBefore', 'recalledSleep'].includes(a.topic))
                      .map(a => a.text)
                      .join(l === 'zh' ? '、' : ', ')}
                  </td>
                  <td>{n.tried?.action}</td>
                </tr>
              );
            return (
              <tr key={n.id}>
                <td>{nightLabel(n.id, l, 'short')}</td>
                <td>{n.bed}</td>
                <td>{n.wake}</td>
                <td>
                  {n.asleep != null ? (
                    <Duration minutes={n.asleep} l={l} size="table" />
                  ) : (
                    <span className="you">{n.recalledSleep}</span>
                  )}
                </td>
                <td>{n.awake}</td>
                <td className="you">{feelingText(n, l)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Section>
  );
}
export function Sources({ report: r, print }: { report: SleepReport; print?: boolean }) {
  const s = copy[r.language],
    zh = r.language === 'zh';
  return (
    <Section title={s.report.provenance} className="sources">
      {provenance(r.facts, r).map((line, i) => (
        <p className="lt-label" key={i}>
          {line}
        </p>
      ))}
      {print && r.facts.averages.nightsWithTimes > 0 && (
        <div className="source-key lt-label">
          <Legend l={r.language} />
          <div>
            <span className="you">{s.report.youSaid}</span>　✦ AI　
            <span className="dashed" />
            {zh ? '只有在床时间' : 'In bed only'}　{zh ? '空白为没有记录' : 'Blank means no record'}
          </div>
        </div>
      )}
    </Section>
  );
}
export function Single({ facts: f, edit }: { facts: ReportFacts; edit?: Edit }) {
  const l = f.language,
    s = copy[l],
    n = f.nights[0],
    previous = f.previous;
  return (
    <>
      {n.inBed != null && (
        <Section title={s.report.timing} className="timing">
          <Metrics row={n} l={l} fields={timingFields} />
        </Section>
      )}
      <StageBreakdown row={n} l={l} />
      {bodyFields.some(k => n[k] != null) && (
        <Section title={s.report.body} className="body-section">
          <Heart row={n} l={l} />
          <Metrics row={n} l={l} fields={bodyFields} />
        </Section>
      )}
      {previous && (
        <Section title={s.report.compare} className="baseline">
          <table className="rt">
            <thead>
              <tr>
                <th />
                <th>{s.report.thisNight}</th>
                <th>{msg(s.report.previous, { count: previous.count })}</th>
                <th>{s.report.change}</th>
              </tr>
            </thead>
            <tbody>
              {singleFields
                .filter(k => metricText(n, k, l))
                .map(k => (
                  <tr key={k}>
                    <td>{s.metric[k]}</td>
                    <td>{metricText(n, k, l)}</td>
                    <td>{metricText(previous.averages, k, l)}</td>
                    <td>
                      <Delta value={f.delta?.[k]} l={l} />
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </Section>
      )}
      {!!n.said.length && (
        <Section title={s.report.youSaid} className="recalled">
          <Said row={n} l={l} edit={edit} />
        </Section>
      )}
    </>
  );
}

export function ReportPage({ screen, report: r, save }: { screen: Screen; report: SleepReport; save: () => void }) {
  const { state, s, run, go, connect } = screen,
    f = r.facts,
    t = s.report;
  const one = f.nights.length === 1;
  const owner = one && state.past?.find(n => n.id === f.nights[0].id)?.investigationId;
  const retry = () => (state.configured ? run('reportRetry', { id: r.id }) : connect('report'));
  const refresh = () => run('reportRewrite', { id: r.id });
  const remaining = state.past?.some(n => r.nightIds.includes(n.id));
  return (
    <main className="page report">
      <Toolbar back={() => go({ page: 'past' })} label={s.app.back}>
        <div className="tools">
          <IconButton label={t.export} icon="tray-up" onClick={save} />
          <Menu label={s.app.more}>
            {close => (
              <>
                {remaining && (
                  <MenuItem
                    role="menuitem"
                    onClick={() => {
                      close();
                      void refresh();
                    }}
                  >
                    {t.rewrite}
                  </MenuItem>
                )}
                <MenuItem
                  role="menuitem"
                  className="danger"
                  onClick={() => {
                    close();
                    void run('reportDelete', { id: r.id });
                  }}
                >
                  {screen.l === 'zh' ? '删除这份报告' : 'Delete report'}
                </MenuItem>
              </>
            )}
          </Menu>
        </div>
      </Toolbar>
      {!!r.changed && (
        <StaleBanner
          text={msg(r.changed === 1 ? t.changed_one : t.changed_other, { count: r.changed })}
          label={t.rewrite}
          action={remaining ? refresh : undefined}
        />
      )}
      <Cover facts={f} />
      {r.writing ? (
        <Conclusions report={r} />
      ) : r.status === 'failed' ? (
        <StatusLine
          text={state.subscription?.status === 'expired' ? s.night.signInAgain : t.noConclusion}
          label={s.app.retry}
          retry={retry}
        />
      ) : (
        <TextButton className="connect" onClick={retry}>
          {state.configured ? t.rewrite : t.connectAi}
        </TextButton>
      )}
      {one ? (
        <Single
          facts={f}
          edit={owner ? (topic, value) => run('editAnswer', { id: owner, topic, value }) : undefined}
        />
      ) : (
        <>
          <WeekChart facts={f} />
          <Averages facts={f} />
          <FeelingPlot facts={f} />
          <Tried facts={f} />
        </>
      )}
      <Next report={r} save={index => run('reportAction', { id: r.id, index })} />
      {!one && <Diary facts={f} />}
      <Sources report={r} />
      {(state.configured || !!state.reportMessages?.length) && <Chat screen={screen} id={r.id} />}
    </main>
  );
}
