import React, { useState } from 'react';
import type { Screen } from '../route';
import { profileFields } from '../../domain/questions';
import { copy, msg } from '../i18n';
import { dayText } from '../../domain/report-format';
import { Icon } from '../components/Icon';
import { EditRow } from '../components/Evidence';
import { Field, Ghost, IconButton, Pill, Section, Segmented, StaleBanner, TextButton } from '../components/ui';
import appInfo from '../../../package.json';

function ApiKey({ s, state, run, error }: Screen & { error?: string }) {
  const t = s.settings;
  const [service, setService] = useState('openai');
  const [address, setAddress] = useState('');
  const [protocol, setProtocol] = useState('openai-completions');
  const [model, setModel] = useState('');
  const [key, setKey] = useState('');
  const [bad, setBad] = useState(false);
  const custom = service === 'custom';
  return (
    <form
      className="api-card"
      onSubmit={async e => {
        e.preventDefault();
        if (!key.trim() || !model.trim()) return;
        const result = await run('configure', {
          provider: service,
          baseUrl: custom ? address : undefined,
          protocol: custom ? protocol : undefined,
          model,
          apiKey: key,
        });
        setBad(!result);
        if (result) setKey('');
      }}
    >
      <Segmented
        value={service}
        label={t.service}
        items={[
          { id: 'anthropic', label: 'Anthropic' },
          { id: 'openai', label: 'OpenAI' },
          { id: 'custom', label: t.custom },
        ]}
        change={id => {
          if (id === service) return;
          setService(id);
          setBad(false);
          setKey('');
          setModel('');
        }}
      />
      {custom && (
        <>
          <label>
            <span className="lt-label">{t.address}</span>
            <Field
              required
              type="url"
              autoComplete="off"
              placeholder="https://…"
              value={address}
              onChange={e => setAddress(e.target.value)}
            />
          </label>
          <div>
            <span className="lt-label">{t.protocol}</span>
            <br />
            <Segmented
              value={protocol}
              label={t.protocol}
              items={[
                { id: 'openai-completions', label: t.openaiCompatible },
                { id: 'anthropic-messages', label: 'Anthropic' },
              ]}
              change={id => {
                setProtocol(id);
                setBad(false);
                setKey('');
              }}
            />
          </div>
        </>
      )}
      <label>
        <span className="lt-label">{t.model}</span>
        <Field value={model} required autoComplete="off" maxLength={200} onChange={e => setModel(e.target.value)} />
      </label>
      <label>
        <span className="lt-label">{t.apiKey}</span>
        <Field
          aria-invalid={bad && error !== 'CANCELLED'}
          type="password"
          required
          autoComplete="off"
          maxLength={4096}
          spellCheck={false}
          value={key}
          onChange={e => {
            setKey(e.target.value);
            setBad(false);
          }}
        />
      </label>
      {bad && error !== 'CANCELLED' && (
        <span className="danger" role="status">
          {error === 'CREDENTIAL_STORAGE_UNAVAILABLE' ? s.error.CREDENTIAL_STORAGE_UNAVAILABLE : t.keyBad}
        </span>
      )}
      <IconButton
        icon={state.task?.kind === 'configure' ? 'close' : 'check'}
        primary
        type={state.busy ? 'button' : 'submit'}
        onClick={state.busy ? () => run('cancel') : undefined}
        label={state.busy ? s.app.cancel : t.connect}
      />
    </form>
  );
}
export function Settings(props: Screen & { error?: string; showKey?: boolean }) {
  const { state, s, l, run, importFile, back, route, error } = props,
    t = s.settings;
  const [open, setOpen] = useState(!!props.showKey);
  const [manual, setManual] = useState(false),
    [code, setCode] = useState('');
  const [failed, setFailed] = useState(false);
  const sub = state.subscription;
  const signing =
    sub?.status === 'signing-in' || state.task?.kind === 'auth' || (state.task?.kind === 'configure' && !open);
  const signed = state.configured && state.model?.authMode === 'chatgpt';
  const login = async () => {
    setFailed(false);
    setOpen(false);
    setCode('');
    setManual(false);
    const ok = await run('loginSubscription');
    setFailed(!ok);
  };
  const appearance = state.appearance ?? 'system';
  return (
    <main className="page settings">
      <div className="page-title">
        <h1 className="t-page">{t.title}</h1>
        {route.connect && <IconButton icon="close" label={s.app.back} onClick={back} />}
      </div>
      <Section title={t.ai}>
        {signing ? (
          <>
            <div className="flex">
              <span className="login-status">{t.signingIn}</span>
              <div className="flex">
                <IconButton
                  icon="external"
                  label={t.reopen}
                  disabled={!sub?.canOpenBrowser}
                  onClick={() => run('openSubscriptionLogin')}
                />
                <IconButton icon="close" label={s.app.cancel} onClick={() => run('cancel')} />
              </div>
            </div>
            <TextButton aria-expanded={manual} onClick={() => setManual(!manual)}>
              {t.noRedirect}
            </TextButton>
            {manual && (
              <form
                className="flex"
                onSubmit={e => {
                  e.preventDefault();
                  void run('submitSubscriptionCode', { code });
                  setCode('');
                }}
              >
                <Field
                  aria-label={t.pasteUrl}
                  autoComplete="off"
                  type="password"
                  value={code}
                  placeholder={t.pasteUrl}
                  onChange={e => setCode(e.target.value)}
                />
                <IconButton type="submit" primary icon="check" label={s.app.done} disabled={!code.trim()} />
              </form>
            )}
          </>
        ) : state.configured ? (
          <>
            <div className="flex">
              <span>
                {signed
                  ? t.connected
                  : msg(t.connectedTo, {
                      provider:
                        state.model?.provider === 'openai'
                          ? 'OpenAI'
                          : state.model?.provider === 'anthropic'
                            ? 'Anthropic'
                            : (state.model?.provider ?? ''),
                    })}
              </span>
              <IconButton
                icon="logout"
                label={t.signOut}
                onClick={() => run(signed ? 'logoutSubscription' : 'disconnect')}
              />
            </div>
            <div className="model-row">
              <span className="lt-label">{t.model}</span>
              {signed && sub?.models.length ? (
                <select
                  className="field"
                  aria-label={t.model}
                  value={state.model?.model}
                  onChange={e => run('configureSubscription', { model: e.target.value })}
                >
                  {sub.models.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span>{state.model?.model}</span>
              )}
            </div>
          </>
        ) : (
          <>
            {failed && error !== 'CANCELLED' ? (
              <StaleBanner
                text={
                  error === 'CREDENTIAL_STORAGE_UNAVAILABLE' ? s.error.CREDENTIAL_STORAGE_UNAVAILABLE : t.signInFailed
                }
                action={login}
                label={s.app.retry}
              />
            ) : (
              <p>{sub?.status === 'expired' ? s.night.signInAgain : t.notConnected}</p>
            )}
            <div className="actions">
              {(!failed || error === 'CANCELLED') &&
                (open ? <Ghost onClick={login}>{t.signIn}</Ghost> : <Pill onClick={login}>{t.signIn}</Pill>)}
              <TextButton aria-expanded={open} onClick={() => setOpen(!open)}>
                {t.otherWays}
                <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} />
              </TextButton>
            </div>
            {open && <ApiKey {...props} />}
          </>
        )}
      </Section>
      <Section title={t.aboutMe}>
        {Object.entries(profileFields).map(([topic, key]) => {
          const f = state.facts.find(f => f.scope === 'profile' && f.topic === topic);
          return (
            <EditRow
              key={topic}
              label={t[key === 'schedule' ? 'usual' : key]}
              topic={topic}
              value={f?.uncertainty?.original ?? String(f?.value ?? '')}
              l={l}
              profile
              edit={(topic, value) => run('setProfile', { topic, value })}
            />
          );
        })}
      </Section>
      <Section title={t.records}>
        {state.imports.map(file => (
          <div key={file.id} className="flex import-row">
            <div>
              {file.name}
              {file.start && file.end && (
                <div className="lt-label">
                  {msg(t.fileRange, { from: dayText(file.start, l), to: dayText(file.end, l) })}
                </div>
              )}
            </div>
            <IconButton
              icon="close"
              label={s.app.remove + ' ' + file.name}
              onClick={() => run('deleteImport', { id: file.id })}
            />
          </div>
        ))}
        <IconButton icon="plus" label={t.import} onClick={() => importFile()} />
      </Section>
      <Section title={t.appearance}>
        <Segmented
          label={t.appearance}
          value={appearance}
          change={value => run('appearance', { appearance: value })}
          items={[
            { id: 'system', label: t.system, icon: 'monitor' },
            { id: 'light', label: t.light, icon: 'sun' },
            { id: 'dark', label: t.dark, icon: 'moon' },
          ]}
        />
      </Section>
      <Section title={t.language}>
        <Segmented
          label={t.language}
          value={state.languagePreference ?? l}
          change={language => run('language', { language })}
          items={[
            { id: 'system', label: t.system, icon: 'monitor' },
            { id: 'zh', label: copy.zh.settings.zh },
            { id: 'en', label: t.en },
          ]}
        />
      </Section>
      <Section title={t.about}>
        <div className="about-info">
          <span>{msg(t.version, { version: appInfo.version })}</span>
          <TextButton onClick={() => window.sleepclaw.request('openNotices')}>
            {t.notices}
            <Icon name="external" size={16} />
          </TextButton>
        </div>
      </Section>
    </main>
  );
}
