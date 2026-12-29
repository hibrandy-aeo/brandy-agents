// The Word version of a document. Real Word styles, lists and tables, so people can go on editing.
import { readFileSync } from 'node:fs';
import { contrast, mix, textOn } from './look.js';
import { chartRows, columnWidths, isNumber, withoutTags } from './markdown.js';
import { unescape, x } from './xml.js';
import { zip } from './zip.js';

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="w14"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
// Twentieths of a point, with margins of 2 cm.
const PAPER = { A4: [11906, 16838], Letter: [12240, 15840] };
const MARGIN = 1134;

/** Width and height of a PNG or JPEG. Word needs them, and no other kind goes in. */
export function pictureSize(data) {
  if (data.length > 24 && data.readUInt32BE(0) === 0x89504e47) return { type: 'png', width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (data.length > 4 && data.readUInt16BE(0) === 0xffd8) {
    for (let at = 2; at + 9 < data.length; ) {
      if (data[at] !== 0xff) return null;
      const mark = data[at + 1];
      if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return { type: 'jpeg', width: data.readUInt16BE(at + 7), height: data.readUInt16BE(at + 5) };
      at += 2 + data.readUInt16BE(at + 2);
    }
  }
  return null;
}

export function docx({ title, subtitle, tokens, rtl }, { look, picture, date, paper = 'A4' }) {
  const [pageWidth, pageHeight] = PAPER[paper];
  const TEXT_WIDTH = pageWidth - 2 * MARGIN;
  const links = [];
  const media = [];
  const lists = [];
  const color = look.color;
  let strong = color;
  while (contrast(strong, '#ffffff') < 4.5) strong = mix(strong, '#000000', 0.12);
  const c = (h) => h.slice(1).toUpperCase();
  const tint = c(mix('#ffffff', color, 0.08));

  const run = (text, f = {}) => {
    const props = [
      f.link && '<w:rStyle w:val="Hyperlink"/>',
      f.code && '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>',
      f.b && '<w:b/>',
      f.i && '<w:i/>',
      f.s && '<w:strike/>',
      f.color && `<w:color w:val="${f.color}"/>`,
      rtl && '<w:rtl/>',
    ].filter(Boolean).join('');
    return text
      .split('\n')
      .map((part, i) => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${x(part)}</w:t></w:r>`)
      .join('');
  };

  const image = (href) => {
    const file = picture(href);
    if (!file) return '';
    const data = readFileSync(file);
    const size = pictureSize(data);
    if (!size) return '';
    const id = media.push({ data, type: size.type });
    const scale = Math.min(1, 642 / size.width, 460 / size.height) * 9525;
    const [cx, cy] = [Math.round(size.width * scale), Math.round(size.height * scale)];
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Picture ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };

  const inline = (list, f = {}) =>
    (list ?? [])
      .map((t) => {
        switch (t.type) {
          case 'strong': return inline(t.tokens, { ...f, b: true });
          case 'em': return inline(t.tokens, { ...f, i: true });
          case 'del': return inline(t.tokens, { ...f, s: true });
          case 'codespan': return run(unescape(t.text), { ...f, code: true });
          case 'br': return '<w:r><w:br/></w:r>';
          case 'image': return image(t.href);
          case 'checkbox': return '';
          case 'html': return run(withoutTags(t.text), f);
          case 'link':
            if (!/^(https?:|mailto:|tel:)/i.test(t.href)) return inline(t.tokens, f);
            return `<w:hyperlink r:id="link${links.push(t.href)}">${inline(t.tokens, { ...f, link: true })}</w:hyperlink>`;
          default: return t.tokens ? inline(t.tokens, f) : run(unescape(t.text ?? t.raw ?? '').replace(/\n/g, ' '), f);
        }
      })
      .join('');

  const p = (inner, props = '') => `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${inner}</w:p>`;
  const style = (name, more = '') => `<w:pStyle w:val="${name}"/>${more}`;

  const table = ({ header, rows }) => {
    const widths = columnWidths({ header, rows }, 92).map((width) => Math.floor(TEXT_WIDTH * width));
    const numbers = header.map((_, i) => rows.length > 0 && rows.every((row) => !row[i]?.text.trim() || isNumber(row[i].text)));
    const cells = (row, head) =>
      row
        .map((one, i) => `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/>${head ? `<w:tcBorders><w:bottom w:val="single" w:sz="10" w:space="0" w:color="${c(strong)}"/></w:tcBorders><w:shd w:val="clear" w:color="auto" w:fill="${tint}"/>` : ''}</w:tcPr>${p(inline(one.tokens, head ? { b: true } : {}), style('TableText', numbers[i] ? '<w:jc w:val="right"/>' : ''))}</w:tc>`)
        .join('');
    return `<w:tbl><w:tblPr>${rtl ? '<w:bidiVisual/>' : ''}<w:tblW w:w="${TEXT_WIDTH}" w:type="dxa"/><w:tblBorders><w:bottom w:val="single" w:sz="4" w:space="0" w:color="D9D9DE"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="D9D9DE"/></w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid><w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${cells(header, true)}</w:tr>${rows.map((row) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells(row)}</w:tr>`).join('')}</w:tbl>${p('', style('Gap'))}`;
  };

  const chart = (rows) => {
    const max = Math.max(...rows.map((row) => row.size), 1);
    const [names, values] = [2700, 1300];
    const step = Math.floor((TEXT_WIDTH - names - values) / 40);
    const cell = (span, width, inner, more = '', right = false) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${more}<w:vAlign w:val="center"/></w:tcPr>${p(inner, style('TableText', right ? '<w:jc w:val="right"/>' : ''))}</w:tc>`;
    const bar = (row) => {
      const long = Math.min(40, Math.max(1, Math.round((40 * row.size) / max)));
      // White lines above and below keep the bars apart.
      const gap = ['top', 'bottom'].map((side) => `<w:${side} w:val="single" w:sz="24" w:space="0" w:color="FFFFFF"/>`).join('');
      const fill = c(row.size === max ? strong : mix('#ffffff', color, 0.45));
      return cell(long, long * step, '', `<w:tcBorders>${gap}</w:tcBorders><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`) + (long < 40 ? cell(40 - long, (40 - long) * step, '') : '');
    };
    return `<w:tbl><w:tblPr><w:tblW w:w="${names + values + 40 * step}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${names}"/>${`<w:gridCol w:w="${step}"/>`.repeat(40)}<w:gridCol w:w="${values}"/></w:tblGrid>${rows
      .map((row) => `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="400"/></w:trPr>${cell(1, names, run(row.name, { b: true }))}${bar(row)}${cell(1, values, run(row.value, { b: true }), '', true)}</w:tr>`)
      .join('')}</w:tbl>${p('', style('Gap'))}`;
  };
  // A box that people can tick in Word.
  const tick = (on) => `<w:sdt><w:sdtPr><w14:checkbox><w14:checked w14:val="${on ? 1 : 0}"/><w14:checkedState w14:val="2612" w14:font="MS Gothic"/><w14:uncheckedState w14:val="2610" w14:font="MS Gothic"/></w14:checkbox></w:sdtPr><w:sdtContent><w:r><w:rPr><w:rFonts w:ascii="MS Gothic" w:hAnsi="MS Gothic" w:eastAsia="MS Gothic" w:hint="eastAsia"/><w:color w:val="${c(strong)}"/></w:rPr><w:t>${on ? '☒' : '☐'}</w:t></w:r></w:sdtContent></w:sdt>${run(' ')}`;

  const list = (token, level = 0, numbering) => {
    const num = numbering ?? lists.push(token.ordered ? 'number' : 'bullet');
    return token.items
      .map((item, at) => {
        let first = true;
        // Neither the first nor the last point stands alone on a page.
        const together = at === 0 || at === token.items.length - 2 ? '<w:keepNext/>' : '';
        return item.tokens
          .map((t) => {
            if (t.type === 'space' || t.type === 'checkbox') return '';
            // A list inside a list keeps its own kind of marker.
            if (t.type === 'list') return list(t, Math.min(level + 1, 3));
            if (!['text', 'paragraph'].includes(t.type)) return block(t);
            const box = item.task && first ? tick(item.checked) : '';
            const props = first && !item.task
              ? style('ListParagraph', `${together}<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${num}"/></w:numPr>`)
              : style('ListParagraph', `${together}<w:ind w:left="${(level + 1) * 400}"${box ? ' w:hanging="340"' : ''}/>`);
            first = false;
            return p(box + inline(t.tokens ?? [t]), props);
          })
          .join('');
      })
      .join('');
  };

  const block = (t) => {
    switch (t.type) {
      case 'heading': return p(inline(t.tokens), style(`Heading${t.depth - 1}`));
      case 'paragraph': case 'text': return p(inline(t.tokens ?? [t]));
      case 'list': return list(t);
      case 'table': return table(t);
      case 'code': {
        const rows = /^chart/i.test(t.lang ?? '') && chartRows(t.text);
        return rows ? chart(rows) : p(run(t.text), style('Code'));
      }
      case 'blockquote': return t.tokens.map((inner) => (['paragraph', 'text'].includes(inner.type) ? p(inline(inner.tokens), style('Quote')) : block(inner))).join('');
      case 'hr': return p('', style('Gap'));
      case 'html': return withoutTags(t.text).trim() ? p(run(withoutTags(t.text).trim().replace(/\n/g, ' '))) : '';
      default: return '';
    }
  };

  const body = [
    p(run([look.name, date].filter(Boolean).join('  ·  ')), style('Kicker')),
    p(run(title), style('Title')),
    p(run(subtitle), style('Subtitle')),
    ...tokens.map(block),
  ].join('');

  const headFont = look.headline === 'sans' ? 'Calibri' : 'Georgia';
  const para = (id, name, props, runs, based = 'Normal', next = 'Normal') =>
    `<w:style w:type="paragraph" w:styleId="${id}"${id === 'Normal' ? ' w:default="1"' : ''}><w:name w:val="${name}"/>${id === 'Normal' ? '' : `<w:basedOn w:val="${based}"/><w:next w:val="${next}"/>`}<w:qFormat/><w:pPr>${props}</w:pPr><w:rPr>${runs}</w:rPr></w:style>`;
  const serif = `<w:rFonts w:ascii="${headFont}" w:hAnsi="${headFont}" w:cs="${headFont}"/>`;
  const size = (pt) => `<w:sz w:val="${pt * 2}"/><w:szCs w:val="${pt * 2}"/>`;
  const styles = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>${size(11)}<w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="150" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>${[
    para('Normal', 'Normal', rtl ? '<w:bidi/>' : '', '<w:color w:val="141414"/>'),
    para('Kicker', 'Kicker', '<w:spacing w:after="240"/>', `<w:b/><w:color w:val="${c(strong)}"/>${size(9.5)}`),
    para('Title', 'Title', '<w:spacing w:after="140" w:line="252" w:lineRule="auto"/>', `${serif}${look.headline === 'sans' ? '<w:b/>' : ''}<w:color w:val="0A0A0A"/>${size(27)}`),
    para('Subtitle', 'Subtitle', `<w:pBdr><w:bottom w:val="single" w:sz="18" w:space="14" w:color="${c(color)}"/></w:pBdr><w:spacing w:after="360"/>`, `<w:color w:val="4A4A52"/>${size(12.5)}`),
    para('Heading1', 'heading 1', '<w:keepNext/><w:keepLines/><w:spacing w:before="400" w:after="130" w:line="264" w:lineRule="auto"/><w:outlineLvl w:val="0"/>', `${serif}${look.headline === 'sans' ? '<w:b/>' : ''}<w:color w:val="0A0A0A"/>${size(17)}`),
    para('Heading2', 'heading 2', '<w:keepNext/><w:keepLines/><w:spacing w:before="280" w:after="80"/><w:outlineLvl w:val="1"/>', `<w:b/><w:color w:val="0A0A0A"/>${size(12)}`),
    para('Heading3', 'heading 3', '<w:keepNext/><w:keepLines/><w:spacing w:before="200" w:after="60"/><w:outlineLvl w:val="2"/>', `<w:b/><w:color w:val="${c(strong)}"/>`),
    para('ListParagraph', 'List Paragraph', '<w:spacing w:after="70"/>', '', 'Normal', 'ListParagraph'),
    para('TableText', 'Table Text', '<w:spacing w:after="0" w:line="264" w:lineRule="auto"/>', size(10), 'Normal', 'TableText'),
    para('Gap', 'Gap', '<w:spacing w:after="60"/>', size(6)),
    para('Quote', 'Quote', `<w:pBdr><w:top w:val="single" w:sz="4" w:space="7" w:color="${tint}"/><w:left w:val="single" w:sz="24" w:space="12" w:color="${c(color)}"/><w:bottom w:val="single" w:sz="4" w:space="7" w:color="${tint}"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="${tint}"/><w:spacing w:before="180" w:after="280"/><w:ind w:left="280"/>`, ''),
    para('Code', 'Code', '<w:shd w:val="clear" w:color="auto" w:fill="F1F1F4"/><w:spacing w:after="180" w:line="264" w:lineRule="auto"/>', `<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>${size(9)}`),
    para('Footer', 'footer', `<w:tabs><w:tab w:val="right" w:pos="${TEXT_WIDTH}"/></w:tabs><w:spacing w:after="0"/>`, `<w:color w:val="6B6B73"/>${size(8)}`),
  ].join('')}<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="${c(strong)}"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`;

  const level = (kind, n) =>
    `<w:lvl w:ilvl="${n}"><w:start w:val="1"/><w:numFmt w:val="${kind === 'number' ? ['decimal', 'lowerLetter', 'lowerRoman', 'decimal'][n] : 'bullet'}"/><w:lvlText w:val="${kind === 'number' ? `%${n + 1}.` : ['•', '–', '•', '–'][n]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${(n + 1) * 400}" w:hanging="300"/></w:pPr><w:rPr><w:b/><w:color w:val="${c(strong)}"/></w:rPr></w:lvl>`;
  const numbering = `${HEAD}<w:numbering ${NS}>${['bullet', 'number'].map((kind, i) => `<w:abstractNum w:abstractNumId="${i}"><w:multiLevelType w:val="hybridMultilevel"/>${[0, 1, 2, 3].map((n) => level(kind, n)).join('')}</w:abstractNum>`).join('')}${lists.map((kind, i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${kind === 'number' ? 1 : 0}"/>${kind === 'number' ? [0, 1, 2, 3].map((n) => `<w:lvlOverride w:ilvl="${n}"><w:startOverride w:val="1"/></w:lvlOverride>`).join('') : ''}</w:num>`).join('')}</w:numbering>`;

  const field = (name) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${name} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const footer = `${HEAD}<w:ftr ${NS}>${p(`${run([look.name, title].filter(Boolean).join(' · '))}<w:r><w:tab/></w:r>${field('PAGE')}${run(' / ')}${field('NUMPAGES')}`, style('Footer'))}</w:ftr>`;
  const rel = (id, type, target, outside) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${x(target)}"${outside ? ' TargetMode="External"' : ''}/>`;
  const rels = (inner) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${inner}</Relationships>`;
  const type = (part, kind) => `<Override PartName="/${part}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`;

  return zip([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${type('word/document.xml', 'document.main')}${type('word/styles.xml', 'styles')}${type('word/numbering.xml', 'numbering')}${type('word/footer1.xml', 'footer')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
    ['_rels/.rels', rels(`${rel('r1', 'officeDocument', 'word/document.xml')}<Relationship Id="r2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>`)],
    ['docProps/core.xml', `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${x(title)}</dc:title><dc:creator>${x(look.name)}</dc:creator></cp:coreProperties>`],
    ['word/document.xml', `${HEAD}<w:document ${NS}><w:body>${body}<w:sectPr><w:footerReference w:type="default" r:id="foot"/><w:pgSz w:w="${pageWidth}" w:h="${pageHeight}"/><w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`],
    ['word/_rels/document.xml.rels', rels(rel('styles', 'styles', 'styles.xml') + rel('num', 'numbering', 'numbering.xml') + rel('foot', 'footer', 'footer1.xml') + links.map((href, i) => rel(`link${i + 1}`, 'hyperlink', href, true)).join('') + media.map(({ type: t }, i) => rel(`img${i + 1}`, 'image', `media/image${i + 1}.${t}`)).join(''))],
    ['word/styles.xml', styles],
    ['word/numbering.xml', numbering],
    ['word/footer1.xml', footer],
    ...media.map(({ data, type: t }, i) => [`word/media/image${i + 1}.${t}`, data]),
  ]);
}
