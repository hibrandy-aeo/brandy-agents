const SHORT_FORMS = /\b(ai|aeo|crm|csv|faq|pdf|pr|roi|seo|ugc|url|utm)\b/gi;

/** "ai-search-audit" as it stands in a sentence: "AI search audit". */
export const skillInWords = (name: string): string =>
  name
    .replace(/[-_]+/g, ' ')
    .trim()
    .replace(SHORT_FORMS, (short) => short.toUpperCase());

export const skillTitle = (name: string): string =>
  skillInWords(name).replace(/^./, (letter) => letter.toUpperCase());
