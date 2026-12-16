import React, { useEffect, useRef, useState } from 'react';
import { MarkdownText } from '../MarkdownText';
import type { Screen } from '../route';
import { Field, IconButton, Spark } from './ui';

export function RichText({ text }: { text: string }) {
  return <MarkdownText type="text" status={{ type: 'complete' }} text={text} />;
}
export function Chat({ screen, id }: { screen: Screen; id?: string }) {
  const { state, s, run } = screen;
  const messages = (id ? state.reportMessages : state.messages) ?? [];
  const [value, setValue] = useState('');
  const bottom = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);
  useEffect(() => {
    if (submitted.current) bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [messages.length, state.busy]);
  return (
    <div className="chat">
      <div role="log">
        {messages.map(m =>
          m.role === 'assistant' ? (
            <div className="reply" key={m.id}>
              <Spark />
              <RichText text={m.text} />
            </div>
          ) : (
            <div className="sent" key={m.id}>
              <div>{m.text}</div>
              {m.failed && !state.busy && (
                <span className="danger">
                  {s.night.notSent}
                  <IconButton
                    icon="refresh"
                    label={s.night.sendAgain}
                    onClick={() => run('retrySend', { id, messageId: m.id })}
                  />
                </span>
              )}
            </div>
          )
        )}
        {messages.at(-1)?.role === 'user' && state.busy && (
          <div className="reply">
            <Spark />
            <span className="lt-label">{s.working.writing}</span>
          </div>
        )}
      </div>
      {state.configured && (
        <form
          ref={bottom}
          className="ask"
          onSubmit={e => {
            e.preventDefault();
            if (!value.trim() || state.busy) return;
            submitted.current = true;
            void run(id ? 'reportAsk' : 'askNight', { id, text: value.trim() });
            setValue('');
          }}
        >
          <Field
            placeholder={s.night.ask}
            value={value}
            onChange={e => setValue(e.target.value)}
            maxLength={20000}
            aria-label={s.night.askLabel}
          />
          <IconButton
            primary
            type="submit"
            icon="arrow-up"
            label={s.app.send}
            disabled={state.busy || !value.trim()}
          />
        </form>
      )}
    </div>
  );
}
