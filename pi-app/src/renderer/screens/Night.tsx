import React, { useState } from 'react';
import { investigationNight, nightLabel } from '../../domain/night';
import type { NightRow } from '../../shared/night';
import { versions, type Screen } from '../route';
import { msg } from '../i18n';
import { IconButton, Menu, MenuItem, Spark, StaleBanner, StatusLine, TextButton } from '../components/ui';
import { Icon } from '../components/Icon';
import { StageChart } from '../components/StageChart';
import { Chat, RichText } from '../components/Chat';
import { Metrics, Said, topicLabel } from '../components/Evidence';

export function revisionTime(date: string, l: 'zh' | 'en') {
  return new Date(date).toLocaleString(l === 'zh' ? 'zh-CN' : 'en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
export function Night(screen: Screen & { selectNight: (id: string) => void }) {
  const { s, l, state, route, go, run, connect, selectNight } = screen;
  const [evidence, setEvidence] = useState(false),
    [version, setVersion] = useState<string>();
  const [showHistory, setHistory] = useState(false);
  const list = versions(state),
    report = list.find(r => r.id === version) ?? list[0],
    i = state.active;
  if (!i || !report) return null;
  const id = investigationNight(i);
  const live = state.past?.find(n => n.investigationId === i.id)?.row;
  const row: NightRow | undefined = report.nightRow ?? live;
  const latest = report.id === list[0].id;
  const changed = live?.said.find(f => f.text !== row?.said.find(old => old.topic === f.topic)?.text);
  const stale = report.status === 'stale';
  const disabled = stale || !latest;
  const saved = state.feedback.filter(f => f.reportId === report.id).at(-1)?.choice;
  const accepted = saved === 'accepted' || saved === 'helped' || saved === 'unhelpful' || saved === 'later';
  const changeRecord = () => go({ page: 'pick', returnTo: route });
  const update = () => {
    setVersion(undefined);
    void run('nightResult');
  };
  const edit = (topic: string, value: string) => {
    setVersion(undefined);
    void run('editAnswer', { id: i.id, topic, value });
  };
  const info = changed
    ? msg(s.night.stale, {
        what: changed.topic === 'recovery' ? s.report.feelings : topicLabel(changed.topic, l),
        value: changed.text,
      })
    : l === 'zh'
      ? '信息改了'
      : 'Information changed';
  const expired = i.aiFailure === 'AUTH_FAILED' || (!state.configured && state.subscription?.status === 'expired');
  return (
    <main className="page night">
      <div className="page-title">
        <span className="lt-label">{nightLabel(id, l, i.scope === 'nap' ? 'nap' : 'night')}</span>
        <Menu label={s.app.more}>
          {close => (
            <>
              <MenuItem
                role="menuitem"
                onClick={() => {
                  close();
                  changeRecord();
                }}
              >
                {s.menu.changeRecord}
              </MenuItem>
              {list.length > 1 && (
                <MenuItem role="menuitem" aria-expanded={showHistory} onClick={() => setHistory(!showHistory)}>
                  {s.menu.versions}
                  <Icon name={showHistory ? 'chevron-up' : 'chevron-right'} size={16} />
                </MenuItem>
              )}
              {showHistory &&
                list.map(r => (
                  <MenuItem
                    role="menuitem"
                    key={r.id}
                    onClick={() => {
                      setVersion(r.id);
                      close();
                    }}
                  >
                    {revisionTime(r.createdAt, l)}
                    {r.id === report.id && <Icon name="check" size={16} />}
                  </MenuItem>
                ))}
              <MenuItem
                role="menuitem"
                onClick={() => {
                  close();
                  selectNight(id);
                }}
              >
                {s.menu.report}
                <Icon name="report" size={18} />
              </MenuItem>
              <hr />
              <MenuItem
                role="menuitem"
                className="danger"
                onClick={() => {
                  close();
                  void run('deleteNight', { id: i.id });
                }}
              >
                {s.menu.delete}
              </MenuItem>
            </>
          )}
        </Menu>
      </div>
      {latest && stale && <StaleBanner text={info} label={s.night.update} action={update} />}
      {latest && !stale && (i.aiFailure || expired) && (
        <StatusLine
          text={expired ? s.night.signInAgain : s.night.noAi}
          label={s.app.retry}
          retry={() => (expired || !state.configured ? connect('night') : update())}
        />
      )}
      <div className={latest && stale ? 'faded' : ''}>
        <h1 className="t-page summary">
          {!report.aiInterpretation && row?.kind === 'saidOnly' && report.summary.includes('「') ? (
            <>
              {report.summary.split('「')[0]}「
              <span className="you">
                {report.summary.slice(report.summary.indexOf('「') + 1, report.summary.lastIndexOf('」'))}
              </span>
              」{report.summary.slice(report.summary.lastIndexOf('」') + 1)}
            </>
          ) : (
            report.summary
          )}
          {report.aiInterpretation && <Spark />}
        </h1>
        {row?.range && <StageChart row={row} l={l} tag={!!report.aiInterpretation} />}
        {report.action && (
          <section className="tonight">
            <div className="lt-label">{s.night.tryTonight}</div>
            <p className="lt-card-title">
              {report.action}
              {/[。.!！?？]$/.test(report.action) ? '' : l === 'zh' ? '。' : '.'}
            </p>
            <div className="actions compact">
              {accepted ? (
                <span className="saved">
                  <Icon name="check" />
                  {s.night.saved}
                </span>
              ) : (
                <IconButton
                  icon="check"
                  label={s.app.ok}
                  primary
                  disabled={disabled}
                  onClick={() => run('feedback', { reportId: report.id, choice: 'accepted' })}
                />
              )}
              <IconButton
                icon="refresh"
                label={s.night.another}
                disabled={disabled}
                onClick={() => {
                  setVersion(undefined);
                  void run('anotherAction', { reportId: report.id });
                }}
              />
            </div>
          </section>
        )}
      </div>
      <button
        type="button"
        className="evidence-toggle"
        aria-expanded={evidence}
        onClick={() => setEvidence(!evidence)}
      >
        <span className="t-h3">{s.night.evidence}</span>
        <Icon name={evidence ? 'chevron-up' : 'chevron-down'} />
      </button>
      {evidence && (
        <div className="evidence">
          {row?.range && (
            <section>
              <div className="flex">
                <span className="lt-label">{msg(s.night.recordOf, { source: row.source ?? '' })}</span>
                <TextButton onClick={changeRecord}>{s.record.change}</TextButton>
              </div>
              <Metrics row={row} l={l} />
            </section>
          )}
          {(latest ? live : row)?.said.length ? (
            <section>
              <p className="lt-label">{s.night.youSaid}</p>
              <Said row={(latest ? live : row)!} l={l} edit={latest ? edit : undefined} />
            </section>
          ) : null}
          {report.aiInterpretation && (
            <section>
              <p className="lt-label">✦ {s.night.interpretation}</p>
              <RichText text={report.aiInterpretation} />
            </section>
          )}
        </div>
      )}
      {!state.configured && !expired && (
        <TextButton className="connect" onClick={() => connect('night')}>
          {s.night.aiAgain}
        </TextButton>
      )}
      {state.configured && !report.aiInterpretation && !i.aiFailure && !stale && (
        <TextButton onClick={update}>{s.night.aiAgain}</TextButton>
      )}
      {(state.configured || state.messages.length > 0) && latest && <Chat screen={screen} />}
    </main>
  );
}
