import { useState } from "react";
import { COMMON_LOCALES, LOCALE_PATTERN, languageName } from "@/lib/locale";
import { Button, Input, Select } from "./ui";

/** Ordered list of locales with a default; first added locale becomes the default. */
export function LocalesInput({
  locales,
  defaultLocale,
  onChange,
  disabled,
}: {
  locales: string[];
  defaultLocale: string;
  onChange: (locales: string[], defaultLocale: string) => void;
  disabled?: boolean;
}) {
  const [custom, setCustom] = useState("");
  const add = (raw: string) => {
    const [lang = "", region] = raw.trim().split(/[-_]/);
    const locale = region ? `${lang.toLowerCase()}-${region.toUpperCase()}` : lang.toLowerCase();
    if (!LOCALE_PATTERN.test(locale) || locales.includes(locale)) return;
    onChange([...locales, locale], defaultLocale || locale);
    setCustom("");
  };
  const remove = (locale: string) => {
    const next = locales.filter((l) => l !== locale);
    onChange(next, defaultLocale === locale ? (next[0] ?? "") : defaultLocale);
  };

  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-2">
        {locales.map((locale) => (
          <li key={locale} className="flex items-center gap-2 rounded-md bg-slate-50 py-1 pr-1 pl-2.5 text-sm ring-1 ring-slate-200">
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name="default-locale"
                checked={locale === defaultLocale}
                onChange={() => onChange(locales, locale)}
                disabled={disabled}
              />
              <span className="font-mono text-xs uppercase">{locale}</span>
              <span className="text-slate-500">{languageName(locale)}</span>
              {locale === defaultLocale ? <span className="text-xs text-indigo-600">default</span> : null}
            </label>
            {!disabled ? (
              <button type="button" onClick={() => remove(locale)} className="rounded px-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700" aria-label={`Remove ${locale}`}>
                ✕
              </button>
            ) : null}
          </li>
        ))}
        {locales.length === 0 ? <li className="text-sm text-slate-500">No languages yet.</li> : null}
      </ul>
      {!disabled ? (
        <div className="flex flex-wrap gap-2">
          <Select
            className="w-56"
            value=""
            onChange={(e) => add(e.target.value)}
            aria-label="Add a language"
          >
            <option value="">Add a language…</option>
            {COMMON_LOCALES.filter((l) => !locales.includes(l)).map((l) => (
              <option key={l} value={l}>
                {languageName(l)} ({l})
              </option>
            ))}
          </Select>
          <div className="flex gap-2">
            <Input className="w-28" placeholder="e.g. pt-BR" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Custom locale" />
            <Button onClick={() => add(custom)} disabled={!custom.trim()}>Add</Button>
          </div>
        </div>
      ) : null}
      <p className="text-xs text-slate-500">The radio button marks the default language: pages without a prefix, and the fallback for missing translations.</p>
    </div>
  );
}
