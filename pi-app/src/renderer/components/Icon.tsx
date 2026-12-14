import React from 'react';
import { icons, type IconName } from './icons';

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name].map(({ type, ...props }, key) => React.createElement(type, { key, ...props }))}
    </svg>
  );
}
