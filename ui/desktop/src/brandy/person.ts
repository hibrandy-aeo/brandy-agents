/** What computers are often set up with, which is nobody's name. */
const NOBODY =
  /^(user|usuario|admin|administrator|owner|guest|test|home|office|work|pc|laptop|desktop|computer|root|default|dell|hp|lenovo|asus|acer|msi|microsoft|windows|public)$/i;

/** The first name in the name of the computer's account. Empty when that does not look like one. */
export function firstNameFrom(account: string): string {
  const [first] = account.trim().split(/[\s._-]+/);
  if (!/^\p{L}{2,20}$/u.test(first) || NOBODY.test(first)) return '';
  const rest = first === first.toUpperCase() ? first.slice(1).toLowerCase() : first.slice(1);
  return first.charAt(0).toUpperCase() + rest;
}

export function greetingAt(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  return 'Good evening';
}
