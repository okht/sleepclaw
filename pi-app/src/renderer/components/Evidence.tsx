import React, { useState } from 'react';
import type { Language } from '../../shared/types';
import type { NightRow } from '../../shared/night';
import { feelings } from '../../shared/night';
import { copy, msg } from '../i18n';
import { Chip, Duration, Field, IconButton, Num } from './ui';

export const evidenceFields = [
  'inBed',
  'deep',
  'core',
  'rem',
  'heartRateAvg',
  'hrvMs',
  'respiratoryRate',
  'oxygenSaturation',
] as const;
export const bodyFields = ['heartRateAvg', 'hrvMs', 'respiratoryRate', 'oxygenSaturation'] as const;
type MetricKey = (typeof evidenceFields)[number] | 'asleep' | 'awake' | 'onset' | 'awakenings' | 'longestAwake';
export function Metrics({
  row,
  l,
  fields = evidenceFields,
}: {
  row: NightRow;
  l: Language;
  fields?: readonly MetricKey[];
}) {
  const s = copy[l],
    f = s.format;
  const units: Partial<Record<MetricKey, string>> = {
    heartRateAvg: f.unitBpm,
    hrvMs: f.unitMs,
    respiratoryRate: f.unitBreaths,
    oxygenSaturation: '%',
    awakenings: f.unitTimes,
  };
  return (
    <div className="metrics">
      {fields.map(key =>
        row[key] == null ? null : (
          <div key={key}>
            <span className="lt-label">
              {s.metric[key === 'heartRateAvg' ? 'heartRate' : key === 'hrvMs' ? 'hrv' : key]}
            </span>
            <div>
              {units[key] ? <Num value={row[key]} unit={units[key]} /> : <Duration minutes={row[key]} l={l} />}
              {key === 'heartRateAvg' && row.heartRateMin != null && (
                <span className="lt-label low">{msg(s.metric.heartRateMin, { value: row.heartRateMin })}</span>
              )}
            </div>
          </div>
        )
      )}
    </div>
  );
}
export function topicLabel(topic: string, l: Language) {
  const s = copy[l];
  const labels: Record<string, string> = {
    recovery: s.report.colFeeling,
    sleep_duration_hours: s.metric.asleep,
    remembered_awakenings: s.metric.awakenings,
    recent_context: l === 'zh' ? '睡前' : 'Before bed',
    recalled_range: s.report.timing,
    wake_reason: l === 'zh' ? '醒来原因' : 'Woke up',
    wokeAt0200: l === 'zh' ? '两点醒来' : '02:00',
    beforeSleep: l === 'zh' ? '睡前' : 'Before bed',
  };
  return labels[topic] ?? s.night.youSaid;
}
export type Edit = (topic: string, value: string) => void;
export function EditRow({
  label,
  topic,
  value,
  l,
  edit,
  previous,
  profile,
}: {
  label: string;
  topic: string;
  value: string;
  l: Language;
  edit?: Edit;
  previous?: string;
  profile?: boolean;
}) {
  const [editing, setEditing] = useState(false),
    [text, setText] = useState(value);
  const s = copy[l];
  function save(newValue: string) {
    edit?.(topic, newValue);
    setEditing(false);
  }
  if (editing)
    return (
      <form
        className="editing"
        onSubmit={e => {
          e.preventDefault();
          save(text.trim());
        }}
      >
        <div className="flex">
          <span className="lt-label">{label}</span>
          <IconButton icon="close" label={s.app.cancel} onClick={() => setEditing(false)} />
        </div>
        {topic === 'recovery' && (
          <div className="chips">
            {feelings.map(f => (
              <Chip key={f} onClick={() => save(f)}>
                {s.today[f]}
              </Chip>
            ))}
          </div>
        )}
        <div className="flex">
          <Field autoFocus aria-label={label} value={text} onChange={e => setText(e.target.value)} maxLength={2048} />
          <IconButton type="submit" primary icon="check" label={s.app.done} disabled={!profile && !text.trim()} />
        </div>
      </form>
    );
  return (
    <div className={'answer-row' + (profile ? ' profile' : '')}>
      <span className="lt-label">{label}</span>
      <span className={profile ? '' : 'you'}>
        {value}
        {previous && <small className="lt-label">{msg(s.night.was, { value: previous })}</small>}
      </span>
      {edit && (
        <IconButton
          icon="pen"
          label={s.app.edit + ' ' + label}
          onClick={() => {
            setText(value);
            setEditing(true);
          }}
        />
      )}
    </div>
  );
}
export function Said({ row, l, edit }: { row: NightRow; l: Language; edit?: Edit }) {
  return (
    <>
      {row.said.map(({ topic, text, previous }, i) => (
        <EditRow
          key={topic + i}
          label={topicLabel(topic, l)}
          topic={topic}
          value={text}
          previous={previous}
          l={l}
          edit={edit}
        />
      ))}
    </>
  );
}
