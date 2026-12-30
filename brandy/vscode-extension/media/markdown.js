// Simple Markdown as elements. Everything an agent writes is set as text, never as HTML.
const make = (tag, ...children) => {
  const node = document.createElement(tag);
  node.append(...children);
  return node;
};

const INLINE = /(`+)(.+?)\1|\*\*(.+?)\*\*|__(.+?)__|(?<![\w*])\*([^*\s][^*]*?)\*(?![\w*])|!?\[([^\]]+)\]\(<?([^)>\s]+)>?(?:\s+"[^"]*")?\)|(https?:\/\/[^\s<>)\]]+[^\s<>)\].,;:!?'"])/s;

export function inline(text) {
  const out = [];
  let rest = text;
  while (rest) {
    const found = INLINE.exec(rest);
    if (!found) break;
    const [all, , code, bold, other, slanted, label, to, address] = found;
    if (found.index > 0) out.push(rest.slice(0, found.index));
    if (code) out.push(make('code', code));
    else if (bold || other) out.push(make('strong', ...inline(bold || other)));
    else if (slanted) out.push(make('em', ...inline(slanted)));
    else if (/^(https?|mailto):/i.test(to ?? address)) {
      const link = make('a', label ?? address);
      link.href = to ?? address;
      link.title = to ?? address;
      out.push(link);
    } else out.push(label);
    rest = rest.slice(found.index + all.length);
  }
  if (rest) out.push(rest);
  return out;
}

const ITEM = /^(\s*)(?:[-*+]|(\d+)[.)])\s+(.*)$/;
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());

/** A list with the lists inside it, by how far each line is moved in. */
function list(rows) {
  const [first] = rows;
  const root = make(first.number ? 'ol' : 'ul');
  if (first.number > 1) root.start = first.number;
  for (let at = 0; at < rows.length; ) {
    const inner = [];
    const row = rows[at++];
    while (at < rows.length && rows[at].space > first.space) inner.push(rows[at++]);
    const item = make('li', ...inline(row.text.replace(/^\[ \]/, '☐').replace(/^\[[xX]\]/, '☑')));
    if (inner.length > 0) item.append(list(inner));
    root.append(item);
  }
  return root;
}

export function markdown(source) {
  const lines = source.split('\n');
  const out = [];
  let at = 0;
  const block = (test) => {
    const rows = [];
    while (at < lines.length && test(lines[at])) rows.push(lines[at++]);
    return rows;
  };
  while (at < lines.length) {
    const line = lines[at];
    const fence = /^\s*(```+|~~~+)/.exec(line)?.[1];
    const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*$/.exec(line);
    if (fence) {
      at++;
      const code = block((one) => !one.trim().startsWith(fence));
      at++;
      out.push(make('pre', make('code', code.join('\n'))));
    } else if (!line.trim()) at++;
    else if (heading) {
      at++;
      out.push(make(`h${Math.min(4, heading[1].length)}`, ...inline(heading[2])));
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      at++;
      out.push(make('hr'));
    } else if (/^\s*>/.test(line)) {
      out.push(make('blockquote', ...markdown(block((one) => /^\s*>/.test(one)).map((one) => one.replace(/^\s*>\s?/, '')).join('\n'))));
    } else if (/^\s*\|/.test(line) && /^\s*\|?\s*:?-+/.test(lines[at + 1] ?? '')) {
      const [head, , ...rows] = block((one) => /^\s*\|/.test(one));
      const row = (tag) => (one) => make('tr', ...cells(one).map((cell) => make(tag, ...inline(cell))));
      out.push(make('table', make('thead', row('th')(head)), make('tbody', ...rows.map(row('td')))));
    } else if (ITEM.test(line)) {
      const rows = block((one) => ITEM.test(one) || /^\s+\S/.test(one)).reduce((all, one) => {
        const [, space, number, text] = ITEM.exec(one) ?? [];
        if (text === undefined) all.at(-1).text += ` ${one.trim()}`;
        else all.push({ space: space.length, number: Number(number) || 0, text });
        return all;
      }, []);
      out.push(list(rows));
    } else {
      const text = [lines[at++], ...block((one) => one.trim() && !/^\s*(```|~~~|#{1,6}\s|>|\|)/.test(one) && !ITEM.test(one))];
      out.push(make('p', ...inline(text.join('\n'))));
    }
  }
  return out;
}
