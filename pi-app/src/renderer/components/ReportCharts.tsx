import React from 'react';
import { feelings, type NightRow, type ReportFacts } from '../../shared/night';
import type { Language } from '../../shared/types';
import { clockOf, dateParts, formatClock, formatDuration, nightLabel } from '../../domain/night';
import { feelingText } from '../../domain/report-format';
import { copy } from '../i18n';
import { Strip, annotation } from './Strip';
import { Legend } from './StageChart';
import { Duration, Section } from './ui';

export function Delta({ value, l }: { value?: number; l: Language }) {
  if (value == null) return null;
  return (
    <span className={'delta ' + (value > 0 ? 'up' : value < 0 ? 'down' : 'flat')}>
      {value !== 0 && (
        <svg width="8" height="7" viewBox="0 0 8 7" role="img" aria-label={value > 0 ? '+' : '−'}>
          <path fill="currentColor" d={value > 0 ? 'M4 0L8 7H0Z' : 'M0 0H8L4 7Z'} />
        </svg>
      )}
      {formatDuration(value, l, true)}
    </span>
  );
}
export function FeelingPlot({ facts: f }: { facts: ReportFacts }) {
  const l = f.language,
    s = copy[l];
  const points = f.nights.filter(n => n.feeling);
  if (f.nights.length < 3 || !points.length) return null;
  const times = points.flatMap(n => (n.asleep == null ? [] : [n.asleep]));
  const start = times.length ? Math.floor(Math.min(...times) / 30) * 30 : 0;
  const step = Math.max(30, Math.ceil((Math.max(start, ...times) - start) / 90) * 30);
  const left = l === 'en' ? 100 : 68;
  const used: { x: number; y: number }[] = [];
  const description = points
    .map(n =>
      [n.label, feelingText(n, l), n.asleep != null ? formatDuration(n.asleep, l) : n.recalledSleep]
        .filter(Boolean)
        .join(' ')
    )
    .join(', ');
  return (
    <Section title={s.report.feelings} className="feelings">
      <svg viewBox="0 0 424 168" width="100%" role="img" aria-label={description}>
        {feelings.map((feeling, i) => (
          <g key={feeling}>
            <text x={0} y={128 - i * 36} className="axis">
              {s.today[feeling]}
            </text>
            <line
              x1={left - 12}
              x2="420"
              y1={124 - i * 36}
              y2={124 - i * 36}
              stroke="var(--line)"
              strokeDasharray="3 4"
            />
          </g>
        ))}
        {!!times.length &&
          [0, 1, 2, 3].map(i => (
            <text className="axis" key={i} textAnchor="middle" x={left + (i * (380 - left)) / 3} y="152">
              {formatDuration(start + i * step, l)}
            </text>
          ))}
        {points.map(n => {
          const x = n.asleep == null ? left - 16 : left + ((n.asleep - start) * (380 - left)) / (3 * step);
          const y = 124 - feelings.indexOf(n.feeling!) * 36;
          const count = used.filter(p => Math.abs(x - p.x) < 32 && y === p.y).length;
          used.push({ x, y });
          const shift = [0, -11, 11][count % 3];
          return (
            <g key={n.id}>
              <title>
                {n.label} {feelingText(n, l)}
              </title>
              <circle
                cx={x}
                cy={y + shift}
                r="4"
                fill={n.asleep == null ? 'var(--paper)' : 'var(--ink)'}
                stroke={n.asleep == null ? 'var(--claw)' : 'var(--ink)'}
                strokeWidth="1.5"
              />
              {count < 3 && (
                <text className="point" x={x + 8} y={y + shift + 3}>
                  {dateParts(n.id, l).shortDay}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </Section>
  );
}
export function WeekChart({ facts: f, print }: { facts: ReportFacts; print?: boolean }) {
  const l = f.language,
    s = copy[l];
  if (!f.averages.nightsWithTimes) return null;
  const bounds = [f.averages.bedMin18, f.averages.wakeMin18].filter((n): n is number => n != null);
  return (
    <Section title={s.report.theseNights} className={'week' + (f.nights.length > 12 ? ' many' : '')}>
      <div className="week-lines">
        {f.nights.map(n => (
          <div className="week-line" key={n.id}>
            <span>{nightLabel(n.id, l, 'short')}</span>
            <div className="week-track">
              <Strip row={n} axis={[240, 840]} />
              {annotation(n) && <span className="ch-tag-text you">{annotation(n)}</span>}
            </div>
            <span>
              {n.asleep != null ? (
                <Duration minutes={n.asleep} l={l} size="table" />
              ) : (
                <span className="you">{n.recalledSleep}</span>
              )}
            </span>
            {print && <span className="you">{feelingText(n, l)}</span>}
          </div>
        ))}
        <div className="averages-lines">
          {bounds.map((time, i) => (
            <span key={i} style={{ left: Math.max(0, Math.min(100, (time - 240) / 6)) + '%' }} />
          ))}
        </div>
      </div>
      <div className="average-axis lt-label">
        {bounds.map((time, i) => (
          <span key={i}>
            {i === 0 ? s.metric.bed : s.metric.wake} {formatClock(time)}
          </span>
        ))}
      </div>
      <Legend l={l} />
    </Section>
  );
}
export function StageBreakdown({ row: n, l }: { row: NightRow; l: Language }) {
  const s = copy[l];
  const keys = ['deep', 'core', 'rem'] as const;
  if (!n.asleep || !keys.some(k => n[k] != null)) return null;
  let x = 0;
  return (
    <Section title={s.report.stages} className="breakdown">
      <svg
        role="img"
        width="100%"
        height="12"
        viewBox="0 0 420 12"
        preserveAspectRatio="none"
        aria-label={keys.map(k => s.stage[k] + ' ' + formatDuration(n[k] ?? 0, l)).join(', ')}
      >
        {keys.map(k => {
          const width = ((n[k] ?? 0) / n.asleep!) * 420;
          const left = x;
          x += width;
          return <rect key={k} x={left} y={0} width={width} height="12" fill={`var(--stage-${k})`} />;
        })}
      </svg>
      <div className="stages">
        {keys.map(k => (
          <div key={k}>
            <span className="lt-label">
              {s.stage[k]} {Math.round(((n[k] ?? 0) / n.asleep!) * 100)}%
            </span>
            <Duration minutes={n[k] ?? 0} l={l} />
          </div>
        ))}
      </div>
    </Section>
  );
}
export function Heart({ row: n, l }: { row: NightRow; l: Language }) {
  if (!n.heartRate?.length || !n.range) return null;
  const hr = n.heartRate,
    start = Date.parse(n.range.start),
    end = Date.parse(n.range.end);
  const values = hr.map(p => p.bpm),
    high = Math.max(...values),
    low = Math.min(...values);
  const x = (time: string) => 8 + ((Date.parse(time) - start) / (end - start)) * 408;
  const y = (v: number) => 24 + ((high - v) / Math.max(1, high - low)) * 64;
  const peak = hr[values.indexOf(high)];
  return (
    <svg
      viewBox="0 0 424 112"
      className="heart"
      role="img"
      aria-label={copy[l].metric.heartRate + ' ' + low + ' – ' + high}
    >
      {n.stages
        ?.filter(s => s.stage === 'awake')
        .map((s, i) => (
          <rect
            key={i}
            x={x(s.start)}
            y="18"
            width={Math.max(1, x(s.end) - x(s.start))}
            height="76"
            fill="var(--stage-awake)"
            opacity=".14"
          />
        ))}
      <path
        d={hr.map((p, i) => `${i ? 'L' : 'M'}${x(p.time)} ${y(p.bpm)}`).join(' ')}
        stroke="var(--stage-awake)"
        strokeWidth="1.6"
        fill="none"
      />
      <circle cx={x(peak.time)} cy={24} r="3" fill="var(--stage-awake)" />
      <text x={Math.min(380, Math.max(42, x(peak.time)))} y={12} textAnchor="middle">
        {clockOf(peak.time)}　{high}
      </text>
      <text x="0" y="109">
        {n.bed}
      </text>
      <text x="424" y="109" textAnchor="end">
        {n.wake}
      </text>
    </svg>
  );
}
