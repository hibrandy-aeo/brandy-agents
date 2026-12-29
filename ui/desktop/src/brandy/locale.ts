/** The app speaks English, with the dates and numbers of the place the computer is set to. */
export function englishFor(systemLocale: string): string {
  try {
    const { region } = new Intl.Locale(systemLocale.replace(/_/g, '-')).maximize();
    return region ? `en-${region}` : 'en';
  } catch {
    return 'en';
  }
}
