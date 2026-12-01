/** Display helpers for locales and countries (Intl, no data files). */

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export function languageName(locale: string): string {
  try {
    return languageNames.of(locale) ?? locale;
  } catch {
    return locale;
  }
}

export function countryName(code: string): string {
  try {
    return regionNames.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** "DE" → 🇩🇪 (regional indicator symbols). */
export function flag(code: string): string {
  if (!/^[A-Za-z]{2}$/.test(code)) return "🏳️";
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/** Locales offered when creating websites; any BCP-47 tag can be typed in as well. */
export const COMMON_LOCALES = [
  "en", "de", "fr", "it", "es", "pt", "nl", "pl", "cs", "sk", "hu", "ro", "bg", "el", "sv", "da",
  "fi", "no", "et", "lv", "lt", "hr", "sl", "sr", "uk", "ru", "tr", "hy", "ka", "ar", "he", "ja",
  "zh", "ko",
];

export const LOCALE_PATTERN = /^[a-z]{2,3}(-[A-Z]{2})?$/;

/** Best name of a product for a list: preferred locales first, then any. */
export function pickName(names: Record<string, string>, preferred: readonly string[] = ["en"]): string {
  for (const locale of preferred) {
    const name = names[locale];
    if (name) return name;
  }
  return Object.values(names)[0] ?? "Untitled product";
}

export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}
