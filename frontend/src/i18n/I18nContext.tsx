import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ar, en, type Messages } from './messages';

export type Lang = 'ar' | 'en';

interface I18n {
  lang: Lang;
  dir: 'rtl' | 'ltr';
  t: (key: keyof Messages) => string;
  /** Pick the localized field of an API object: L(lesson, 'title') -> title_ar | title_en */
  L: (obj: object | null | undefined, field: string) => string;
  setLang: (l: Lang) => void;
  toggle: () => void;
}

const Ctx = createContext<I18n | null>(null);
const STORAGE_KEY = 'palmind.lang';

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'ar' || saved === 'en') return saved;
  } catch {
    /* ignore */
  }
  return 'ar';
}

export function I18nProvider({ children, initial }: { children: ReactNode; initial?: Lang }) {
  const [lang, setLangState] = useState<Lang>(initial ?? initialLang());
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* ignore */
    }
  }, [lang, dir]);

  const setLang = useCallback((l: Lang) => setLangState(l), []);
  const value = useMemo<I18n>(() => {
    const dict = lang === 'ar' ? ar : en;
    return {
      lang,
      dir,
      t: (key) => dict[key] ?? String(key),
      L: (obj, field) => {
        if (!obj) return '';
        const o = obj as Record<string, unknown>;
        if (!field) return String(o[lang] ?? o.ar ?? ''); // plain {ar, en} objects (e.g. quiz options)
        return String(o[`${field}_${lang}`] ?? o[`${field}_ar`] ?? o[field] ?? '');
      },
      setLang,
      toggle: () => setLangState((l) => (l === 'ar' ? 'en' : 'ar')),
    };
  }, [lang, dir, setLang]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
