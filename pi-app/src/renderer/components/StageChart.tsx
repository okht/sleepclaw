import React from 'react';
import type { NightRow } from '../../shared/night';
import type { Language } from '../../shared/types';
import { clockOf, duration, formatClock, longestWake } from '../../domain/night';
import { copy, msg } from '../i18n';
import { annotation, rowTime, stageColor, Strip } from './Strip';
import { Duration } from './ui';

const lanes = ['awake', 'rem', 'core', 'deep'] as const;
export function StageChart({
  row,
  l,
  tag = true,
  compact,
}: {
  row: NightRow;
  l: Language;
  tag?: boolean;
  compact?: boolean;
}) {
  const { bed, wake, bedMin18, range, stages } = row,
    s = copy[l];
  if (!bed || !wake || bedMin18 == null || !range) return null;
  const meta = (
    <div className="chart-meta">
      <span className="n-small">{rowTime(row)}</span>
      {(['asleep', 'awake'] as const).map(k =>
        row[k] == null ? null : (
          <span key={k}>
            <span className="lt-label">{s.metric[k]}</span>
            <Duration minutes={row[k]} l={l} size="small" />
          </span>
        )
      )}
    </div>
  );
  if (row.kind === 'inBedOnly' || !stages?.length)
    return (
      <div className="stage-chart bed-only">
        {meta}
        <Strip row={row} label={s.stage.inBed + ' ' + rowTime(row)} />
      </div>
    );
  const first = Math.floor(bedMin18 / 60) * 60,
    end = Math.ceil((bedMin18 + duration(range)) / 60) * 60,
    total = end - first;
  const x = (time: string) =>
    ((bedMin18 - first + (Date.parse(time) - Date.parse(range.start)) / 60000) / total) * 390 + 33;
  const lane = (stage: string) => 20 + lanes.indexOf(stage as (typeof lanes)[number]) * 28;
  const focus = longestWake(stages),
    reason = tag && annotation(row);
  const chartLabel =
    msg(s.night.chartLabel, { from: bed, to: wake }) +
    stages
      .filter(stage => stage.stage === 'awake')
      .map(stage => msg(s.night.chartAwake, { from: clockOf(stage.start), to: clockOf(stage.end) }))
      .join('');
  return (
    <div className="stage-chart">
      {!compact && meta}
      <svg width="100%" viewBox="0 0 424 144" role="img" aria-label={chartLabel}>
        {Array.from({ length: Math.min(total / 60 + 1, 49) }, (_, i) => {
          const at = 33 + ((i * 60) / total) * 390;
          return (
            <g key={i}>
              <line x1={at} y1={20} x2={at} y2={122} stroke="var(--line)" />
              {i % (total > 720 ? 4 : 2) === 0 && (
                <text x={at} y="139" textAnchor={i === 0 ? 'start' : at > 405 ? 'end' : 'middle'}>
                  {formatClock(first + i * 60)}
                </text>
              )}
            </g>
          );
        })}
        {lanes.map(k => (
          <text x="0" y={lane(k) + 12} key={k}>
            {s.stage[k]}
          </text>
        ))}
        {stages.map((stage, i) => {
          const prev = stages[i - 1];
          if (
            !prev ||
            prev.stage === 'unspecified' ||
            stage.stage === 'unspecified' ||
            Date.parse(prev.end) !== Date.parse(stage.start)
          )
            return null;
          const left = x(stage.start);
          return (
            <line
              key={i}
              x1={left}
              x2={left}
              y1={lane(prev.stage) + 9}
              y2={lane(stage.stage) + 9}
              stroke="var(--stage-connector)"
            />
          );
        })}
        {stages.map((stage, i) => {
          const left = x(stage.start),
            width = Math.max(1.5, x(stage.end) - left);
          return stage.stage === 'unspecified' ? (
            <rect
              key={i}
              x={left}
              width={width}
              y="48"
              height="74"
              rx="3"
              fill="var(--stage-connector)"
              fillOpacity=".4"
            />
          ) : (
            <rect
              key={i}
              x={left}
              width={width}
              y={lane(stage.stage)}
              height="18"
              rx={Math.min(3, width / 2)}
              fill={stageColor(stage.stage)}
            />
          );
        })}
        {reason && focus && (
          <text
            className="annotation"
            x={Math.max(60, Math.min(384, (x(focus.start) + x(focus.end)) / 2))}
            y="13"
            textAnchor="middle"
          >
            {reason.length > 12 ? reason.slice(0, 11) + '…' : reason}
          </text>
        )}
      </svg>
    </div>
  );
}
export function Legend({ l }: { l: Language }) {
  return (
    <div className="legend">
      {lanes.map(k => (
        <span key={k}>
          <i style={{ background: stageColor(k) }} />
          {copy[l].stage[k]}
        </span>
      ))}
    </div>
  );
}
