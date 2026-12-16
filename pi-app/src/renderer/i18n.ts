import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import strings from './strings.json';

export const i18n = i18next.createInstance();
void i18n.use(initReactI18next).init({
  lng: 'zh',
  fallbackLng: 'en',
  initImmediate: false,
  resources: { zh: { translation: strings.zh }, en: { translation: strings.en } },
  interpolation: { escapeValue: false },
});
export type Strings = typeof strings.zh;
export const copy = strings;
export function msg(template: string, values: Record<string, string | number>) {
  return template.replace(/\{\{(\w+)\}\}/g, (whole, key) => String(values[key] ?? whole));
}
