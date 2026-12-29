// How long a post is on each platform, counted the way the platform does.
import { mendDays } from './studio/mend.js';

const n = (x) => Number(x).toLocaleString('en-US');

export const LIMITS = {
  x: { name: 'X', max: 280, see: null }, linkedin: { name: 'LinkedIn', max: 3000, see: 210 }, instagram: { name: 'Instagram', max: 2200, see: 125 },
  threads: { name: 'Threads', max: 500, see: null }, facebook: { name: 'Facebook', max: 63206, see: 477 }, tiktok: { name: 'TikTok', max: 4000, see: 100 },
  bluesky: { name: 'Bluesky', max: 300, see: null }, google_ads_headline: { name: 'Google Ads headline', max: 30, see: null }, google_ads_description: { name: 'Google Ads description', max: 90, see: null },
};
export function postLength(text, platform) {
  if (platform === 'x') {
    let t = String(text).normalize('NFC').replace(/https?:\/\/\S+/g, 'x'.repeat(23));
    let c = 0;
    for (const { segment } of new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(t)) {
      if (/\p{Extended_Pictographic}/u.test(segment)) { c += 2; continue; }
      for (const ch of segment) { const p = ch.codePointAt(0); c += p <= 4351 || (p >= 8192 && p <= 8205) || (p >= 8208 && p <= 8223) || (p >= 8242 && p <= 8247) ? 1 : 2; }
    }
    return c;
  }
  if (platform === 'bluesky') return [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(String(text))].length;
  return [...String(text)].length;
}
export function checkPost({ text, platform }) {
  const p = LIMITS[platform];
  if (!p) throw new Error(`Choose one of: ${Object.keys(LIMITS).join(', ')}.`);
  const len = postLength(text, platform);
  const tags = (text.match(/(^|\s)#[\p{L}\p{N}_]+/gu) || []).length;
  const notes = [];
  if (len > p.max) notes.push(`Too long by ${len - p.max}.`);
  if (p.see && len > p.see) notes.push(`About the first ${p.see} characters show before "more": "${[...text].slice(0, p.see).join('').replace(/\s+/g, ' ')}"`);
  if (platform === 'x' && /https?:\/\//.test(text)) notes.push('Links count as 23 characters each.');
  if (platform === 'x' && tags > 2) notes.push(`${tags} hashtags. One or two is plenty on X.`);
  if (platform === 'instagram' && tags > 5) notes.push(`${tags} hashtags. Instagram recommends 3 to 5.`);
  for (const wrong of mendDays(text).fixed) notes.push(`"${wrong}" is another weekday. Put the day or the date right.`);
  return `${p.name}: ${n(len)} of ${n(p.max)} characters. ${len <= p.max ? 'It fits.' : 'It does not fit.'}${notes.length ? '\n' + notes.map((x) => '- ' + x).join('\n') : ''}\nAccounts with paid plans may have higher limits.`;
}

/** One text on one platform, or the posts of a whole job in one call. */
export function checkPosts({ posts, text, platform }) {
  const all = posts?.length ? posts : [{ text, platform }];
  if (all.length === 1) return checkPost({ text: String(all[0].text ?? ''), platform: all[0].platform });
  return all.map((post, i) => `${i + 1}. ${checkPost({ text: String(post.text ?? ''), platform: post.platform }).split('\n').filter((line) => !line.startsWith('Accounts with')).join('\n')}`).join('\n');
}

const PLATFORM = /^(platform|channel|network|where)\b/i;
const TEXT = /^(full |post )?(post|text|copy|caption|content)\b/i;
const keyOf = (name) => {
  const word = String(name).toLowerCase();
  return /^(x|twitter|x\s*[/(].*)$/.test(word) ? 'x' : Object.keys(LIMITS).find((key) => word.startsWith(key));
};
/** The posts of a calendar that are too long for their platform, so nobody has to send each one for a check first. */
export function longPosts(sheets) {
  const long = [];
  let count = 0;
  for (const { header, rows } of sheets) {
    const where = header.findIndex((name) => PLATFORM.test(name));
    const what = header.map((name, i) => [name, i]).filter(([name]) => TEXT.test(name)).map(([, i]) => i);
    if (where < 0 || !what.length) continue;
    rows.forEach((row, at) => {
      const key = keyOf(row[where]?.text ?? '');
      const text = what.map((i) => row[i]?.text ?? '').sort((a, b) => b.length - a.length)[0];
      if (!key || !text) return;
      count++;
      const over = postLength(text, key) - LIMITS[key].max;
      if (over > 0) long.push(`row ${at + 2} (${LIMITS[key].name}, ${over} too long)`);
    });
  }
  return { count, long };
}
