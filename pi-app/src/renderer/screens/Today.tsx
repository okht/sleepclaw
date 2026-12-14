import React, { useState } from 'react';
import { feelings } from '../../shared/night';
import { msg } from '../i18n';
import { Chip, IconButton, Owl, OwnAnswer, Pill, TextButton, Toolbar } from '../components/ui';
import { Strip } from '../components/Strip';
import type { Screen } from '../route';
import { clockOf, longestWake } from '../../domain/night';
import { StatusLine } from '../components/ui';

export function Launch() {
  return (
    <main className="center launch">
      <Owl />
    </main>
  );
}
export function Broken({ state, s, l, run }: Screen) {
  const date = state.recovery?.backupAt;
  const time =
    date &&
    new Intl.DateTimeFormat(l === 'zh' ? 'zh-CN' : 'en-GB', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(date));
  return (
    <main className="center">
      <Owl />
      <h1 className="t-page">{s.broken.title}</h1>
      {time && <p className="lt-label">{msg(s.broken.backupAt, { time })}</p>}
      <div className="actions">
        {date && <Pill onClick={() => run('restoreBackup')}>{s.broken.useBackup}</Pill>}
        <TextButton onClick={() => run('resetData')}>{s.broken.startOver}</TextButton>
      </div>
    </main>
  );
}
export function Today({ state, s, route, run }: Screen) {
  const [custom, setCustom] = useState(false);
  const report =
    route.page === 'checkin' &&
    (state.reports.find(r => r.id === route.reportId) ?? state.plannedActions?.find(p => p.id === route.reportId));
  return (
    <main className="center today">
      <Owl />
      <h1 className="t-page">{report ? msg(s.today.checkin, { action: report.action }) : s.today.question}</h1>
      <div className="chips">
        {report
          ? (['helped', 'unhelpful', 'later'] as const).map(choice => (
              <Chip key={choice} onClick={() => run('checkin', { reportId: report.id, choice })}>
                {s.today[choice]}
              </Chip>
            ))
          : feelings.map(feeling => (
              <Chip key={feeling} onClick={() => run('startNight', { feeling, fresh: route.fresh })}>
                {s.today[feeling]}
              </Chip>
            ))}
      </div>
      {!report &&
        (custom ? (
          <OwnAnswer
            label={s.today.other}
            placeholder={s.today.otherPlaceholder}
            send={s.app.send}
            submit={text => run('startNight', { text, fresh: route.fresh })}
          />
        ) : (
          <IconButton className="other" label={s.today.other} icon="pen" onClick={() => setCustom(true)} />
        ))}
    </main>
  );
}
export function Question({ state, s, l, run, back }: Screen) {
  const [picked, setPicked] = useState<string[]>([]);
  const [custom, setCustom] = useState(false);
  const q = state.question;
  const row = state.past?.find(n => n.investigationId === state.active?.id)?.row;
  const focus = q?.ai && row?.stages && longestWake(row.stages);
  if (!q)
    return (
      <main className="page">
        <Toolbar back={back} label={s.app.back} />
        <Pill className="resume-result" onClick={() => run('nightResult')}>
          {s.app.seeResult}
        </Pill>
      </main>
    );
  const submit = (value?: string) => run('answerNight', { questionId: q.id, value, skip: value === undefined });
  const choose = (option: string) => {
    if (!q.multi) {
      void submit(option);
      return;
    }
    const exclusive = (v: string) =>
      [s.questions.options.beforeSleep.at(-1), s.questions.options.bedroom.at(-1)].includes(v);
    setPicked(current =>
      current.includes(option)
        ? current.filter(v => v !== option)
        : exclusive(option)
          ? [option]
          : [...current.filter(v => !exclusive(v)), option]
    );
  };
  return (
    <main className="page question">
      <Toolbar back={back} label={s.app.back}>
        <IconButton label={s.app.seeResult} icon="skip" onClick={() => run('nightResult')} />
      </Toolbar>
      <div className={focus ? 'followup' : 'basic'}>
        {state.active?.aiFailure && (
          <StatusLine text={s.questions.aiDown} label={s.app.retry} retry={() => run('retryQuestion')} />
        )}
        {focus && row && (
          <div className="focus">
            <Strip row={row} focus={focus} />
            <div className="lt-label">
              {clockOf(focus.start)} – {clockOf(focus.end)}
            </div>
          </div>
        )}
        <h1 className="t-page">{q.text}</h1>
        {!!q.options?.length && (
          <div className="chips">
            {q.options.map((o, i) => (
              <Chip
                key={i}
                aria-pressed={q.multi ? picked.includes(o) : undefined}
                className={picked.includes(o) ? 'on' : ''}
                onClick={() => choose(o)}
              >
                {o}
              </Chip>
            ))}
          </div>
        )}
        {(custom || !q.options?.length) && (
          <OwnAnswer
            label={s.questions.writeOwn}
            placeholder={q.topic === 'usual_schedule' ? s.questions.schedulePlaceholder : s.questions.writeOwn}
            send={s.app.send}
            submit={text => submit([...picked, text].join(l === 'zh' ? '、' : ', '))}
          />
        )}
        <div className="actions compact">
          {q.multi && (
            <IconButton
              primary
              icon="check"
              disabled={!picked.length}
              label={s.app.ok}
              onClick={() => submit(picked.join(l === 'zh' ? '、' : ', '))}
            />
          )}
          {!!q.options?.length && (
            <IconButton
              icon="pen"
              label={s.questions.writeOwn}
              aria-expanded={custom}
              onClick={() => setCustom(!custom)}
            />
          )}
          <IconButton icon="arrow-right" label={s.app.skip} onClick={() => submit()} />
        </div>
      </div>
    </main>
  );
}
export function Working({ s, state, back }: Screen) {
  const row = state.past?.find(n => n.investigationId === state.active?.id)?.row;
  const wake = row && longestWake(row.stages ?? []);
  return (
    <main className="center waiting">
      <Owl />
      <p role="status">{wake ? msg(s.working.looking, { time: clockOf(wake.start) }) : s.working.writing}</p>
      <IconButton icon="close" label={s.app.cancel} onClick={back} />
    </main>
  );
}
