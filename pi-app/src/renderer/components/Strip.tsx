import React, { useId } from 'react';
import type { Interval, NightRow, Stage } from '../../shared/night';
import { clockOf, duration } from '../../domain/night';

export const stageColor = (stage: Stage['stage']) =>
  stage === 'unspecified' ? 'var(--stage-connector)' : `var(--stage-${stage})`;
export const isFocus = (stage: Stage, focus?: Interval) =>
  focus &&
  stage.stage === 'awake' &&
  clockOf(stage.start) === clockOf(focus.start) &&
  clockOf(stage.end) === clockOf(focus.end);
export const rowTime = (row: NightRow) => (row.bed && row.wake ? row.bed + ' – ' + row.wake : '');
export const annotation = (row: NightRow) =>
  row.said.find(s => /^(woke|wake_reason|disturbance)/i.test(s.topic))?.text;

export function Strip({
  row,
  axis,
  focus,
  height = 8,
  label,
}: {
  row: NightRow;
  axis?: [number, number];
  focus?: Interval;
  height?: number;
  label?: string;
}) {
  const clip = 'bounds' + useId().replaceAll(':', '');
  const detail = label ?? row.label + ' ' + rowTime(row);
  const full = focus ? 20 : height;
  const range = row.range;
  if (!range || row.bedMin18 == null) return <span className="empty-strip" style={{ height: full }} />;
  const bed = row.bedMin18,
    span = duration(range);
  if (axis && (bed >= axis[1] || bed + span <= axis[0])) {
    return (
      <span className="ch-axis off-axis" aria-label={detail}>
        {rowTime(row)}
      </span>
    );
  }
  const [origin, end] = axis ?? [bed, bed + span];
  const pos = (min: number) => ((min - origin) * 420) / (end - origin);
  const left = pos(bed),
    width = pos(bed + span) - left;
  const y = (full - height) / 2;
  return (
    <svg
      className="strip"
      role="img"
      aria-label={detail}
      width="100%"
      height={full}
      viewBox={`0 0 420 ${full}`}
      preserveAspectRatio="none"
    >
      <defs>
        <clipPath id={clip}>
          <rect x={left} y={y} width={width} height={height} rx={height / 2} />
        </clipPath>
      </defs>
      {row.kind === 'inBedOnly' ? (
        <rect
          x={left + 0.5}
          y={y + 0.5}
          width={Math.max(0, width - 1)}
          height={height - 1}
          rx={height / 2}
          fill="none"
          stroke="var(--ink-3)"
          vectorEffect="non-scaling-stroke"
          strokeDasharray="2 3"
        />
      ) : (
        row.stages?.map((stage, i) => {
          const x = pos(bed + (Date.parse(stage.start) - Date.parse(range.start)) / 60000),
            w = (duration(stage) * 420) / (end - origin);
          const hit = isFocus(stage, focus);
          return (
            <rect
              key={i}
              x={x}
              width={Math.max(0.5, w + 0.15)}
              y={hit ? 0 : y}
              height={hit ? full : height}
              rx={hit ? 2 : 0}
              fill={stageColor(stage.stage)}
              opacity={focus && !hit ? 0.32 : 1}
              clipPath={hit ? undefined : `url(#${clip})`}
            />
          );
        })
      )}
    </svg>
  );
}
export function StripAxis() {
  return (
    <div className="strip-axis" aria-hidden="true">
      {[0, 4, 8, 12].map((n, i) => (
        <span
          className="ch-axis"
          key={n}
          style={{ left: (n / 14) * 100 + '%', transform: i ? 'translateX(-50%)' : '' }}
        >
          {['20:00', '00:00', '04:00', '08:00'][i]}
        </span>
      ))}
    </div>
  );
}
