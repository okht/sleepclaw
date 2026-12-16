import React, { useEffect, useRef, useState, type ReactNode, type ComponentProps } from 'react';
import type { Language } from '../../shared/types';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { copy } from '../i18n';

type ButtonProps = ComponentProps<'button'>;
function button(style: string) {
  return function Button({ className = '', ...props }: ButtonProps) {
    return <button type="button" {...props} className={style + (className ? ' ' + className : '')} />;
  };
}
export const Chip = button('chip');
export const Pill = button('pill');
export const Ghost = button('ghost');
export const TextButton = button('tx');
export const MenuItem = button('mi');
export function Field(props: ComponentProps<'input'>) {
  return <input {...props} className={'field ' + (props.className ?? '')} />;
}
export function IconButton({
  icon,
  label,
  primary,
  size,
  className = '',
  ...props
}: ButtonProps & {
  icon: IconName;
  label: string;
  primary?: boolean;
  size?: number;
}) {
  return (
    <button
      type="button"
      {...props}
      className={((primary ? 'ibp' : 'ib') + ' ' + className).trim()}
      title={label}
      aria-label={label}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}
export function Segmented<T extends string>({
  items,
  label,
  value,
  change,
}: {
  items: { id: T; label: string; icon?: IconName }[];
  label: string;
  value: T;
  change(id: T): void;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {items.map(item => (
        <button
          type="button"
          key={item.id}
          className={value === item.id ? 'on' : ''}
          onClick={() => change(item.id)}
          aria-pressed={value === item.id}
          title={item.label}
          aria-label={item.label}
        >
          {item.icon ? <Icon name={item.icon} size={18} /> : item.label}
        </button>
      ))}
    </div>
  );
}
export function Menu({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        box.current?.querySelector('button')?.focus();
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        const items = [...(box.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        const up = e.key === 'ArrowUp';
        const next =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? items.length - 1
              : index < 0
                ? up
                  ? items.length - 1
                  : 0
                : (index + (up ? -1 : 1) + items.length) % items.length;
        items[next]?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div
      ref={box}
      className="menu"
      onBlur={e => {
        if (e.relatedTarget && !box.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <IconButton
        icon="more"
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className={open ? 'on' : ''}
        onClick={() => setOpen(!open)}
      />
      {open && (
        <div role="menu" className="popover" aria-label={label}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
export interface ToastData {
  text: string;
  icon?: IconName;
  label?: string;
  action?: () => void;
}
export function Toast({ text, icon, label, action }: ToastData) {
  return (
    <div className="toast" role="status">
      <span>{text}</span>
      {icon && label && <IconButton icon={icon} label={label} size={18} onClick={action} />}
    </div>
  );
}
export function StatusLine({ text, label, retry }: { text: string; label: string; retry: () => void }) {
  return (
    <div className="status-line" role="status">
      <TextButton onClick={retry}>{text}</TextButton>
      <IconButton icon="refresh" label={label} size={18} onClick={retry} />
    </div>
  );
}
export function StaleBanner({ text, label, action }: { text: string; label?: string; action?: () => void }) {
  return (
    <div role="status" className={'amber' + (action ? ' clickable' : '')}>
      <span>{text}</span>
      {action && label && <IconButton icon="refresh" label={label} primary size={18} onClick={action} />}
    </div>
  );
}
export function Spark() {
  return (
    <span className="spark" role="img" aria-label="AI">
      ✦
    </span>
  );
}
export function Section({
  title,
  ai,
  children,
  className = '',
}: {
  title?: string;
  ai?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={'section ' + className}>
      {title && (
        <h2 className="t-h3">
          {title}
          {ai && <Spark />}
        </h2>
      )}
      {children}
    </section>
  );
}
export function Num({
  value,
  unit,
  size = 'metric',
}: {
  value: string | number;
  unit?: string;
  size?: 'hero' | 'metric' | 'small' | 'table';
}) {
  return (
    <span className={'n-' + size}>
      {value}
      {unit && <span className="lt-unit">{unit}</span>}
    </span>
  );
}
export function Duration({
  minutes,
  l,
  size = 'metric',
  short,
}: {
  minutes: number;
  l: Language;
  size?: 'metric' | 'small' | 'table';
  short?: boolean;
}) {
  const h = Math.floor(Math.abs(minutes) / 60),
    m = Math.abs(minutes) % 60,
    f = copy[l].format;
  return (
    <span className="duration">
      {h > 0 && <Num value={h} unit={f.unitHour} size={size} />}
      {(m > 0 || !h) && <Num value={m} unit={short || h ? f.unitMinShort : f.unitMin} size={size} />}
    </span>
  );
}
export function Owl({ size = 56 }: { size?: number }) {
  return <img src={new URL('../assets/owl-mark.svg', import.meta.url).href} alt="" width={size} height={size} />;
}
export function Toolbar({ back, label, children }: { back?: () => void; label: string; children?: ReactNode }) {
  return (
    <div className="toolbar">
      {back ? <IconButton icon="chevron-left" label={label} onClick={back} /> : <span />}
      {children}
    </div>
  );
}
export function OwnAnswer({
  label,
  placeholder,
  send,
  submit,
}: {
  label: string;
  placeholder: string;
  send: string;
  submit: (text: string) => void;
}) {
  const [value, setValue] = useState('');
  return (
    <form
      className="own"
      onSubmit={e => {
        e.preventDefault();
        if (value.trim()) submit(value.trim());
      }}
    >
      <textarea
        autoFocus
        className="field"
        aria-label={label}
        placeholder={placeholder}
        maxLength={4000}
        value={value}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <IconButton type="submit" primary icon="arrow-up" label={send} disabled={!value.trim()} />
    </form>
  );
}
