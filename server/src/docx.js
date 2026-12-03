// Course -> Word document (.docx), the same content and look as the course PDF: logos, title band, details,
// description, objectives, audience, prerequisites, and the outline (days > lessons > points and exercise boxes).
// A .docx is a ZIP of XML parts; it is written here directly (JSZip), so no Word library is needed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { PDF_FIELDS, noteParts, richBlocks, repeatsDay, leadTerm } from './pdf.js';

const LOGO_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'logos');
const C = { ink: '2B0A0B', ink2: '5F4543', muted: '8F7471', line: 'ECDCD8', accent: '8E1B1E', band: 'F6EBE8', soft: 'F8E9E8', warn: 'FF7A45', warnInk: 'C2410C', warnSoft: 'FFF1EA' };
const DAY = /^(day\s*\d+)\s*[:\-–—]?\s*(.*)$/i;
const fmtMins = (m) => (!m ? '' : m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
// A4, 2 cm side margins: the text is 9638 twips wide
const PAGE = { w: 11906, h: 16838, side: 1134, top: 1080, bottom: 1080 }, TEXT_W = PAGE.w - PAGE.side * 2;

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

/** A run of text. o: b, i, u, color, size (pt), caps spacing (twips). Line breaks become <w:br/>. */
function run(text, o = {}) {
  const pr = [o.b && '<w:b/>', o.i && '<w:i/>', o.u && '<w:u w:val="single"/>', o.color && `<w:color w:val="${o.color}"/>`,
    o.spacing && `<w:spacing w:val="${o.spacing}"/>`, o.size && `<w:sz w:val="${Math.round(o.size * 2)}"/><w:szCs w:val="${Math.round(o.size * 2)}"/>`,
    o.shade && `<w:shd w:val="clear" w:color="auto" w:fill="${o.shade}"/>`].filter(Boolean).join('');
  return String(text ?? '').split('\n').map((part, k) => `${k ? '<w:r><w:br/></w:r>' : ''}<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(part)}</w:t></w:r>`).join('');
}
/** A paragraph of runs. o: before/after spacing (twips), indent left/hanging, shade, border left/bottom, keepNext, tabs, align. */
function para(runs, o = {}) {
  const pr = [o.keepNext && '<w:keepNext/>',
    (o.borderLeft || o.borderBottom || o.borderTop) && `<w:pBdr>${o.borderTop ? `<w:top w:val="single" w:sz="${o.borderTop.size || 4}" w:space="6" w:color="${o.borderTop.color}"/>` : ''}${o.borderLeft ?`<w:left w:val="single" w:sz="${o.borderLeft.size || 24}" w:space="${o.borderLeft.space ?? 8}" w:color="${o.borderLeft.color}"/>` : ''}${o.borderBottom ? `<w:bottom w:val="single" w:sz="${o.borderBottom.size || 18}" w:space="6" w:color="${o.borderBottom.color}"/>` : ''}</w:pBdr>`,
    o.shade && `<w:shd w:val="clear" w:color="auto" w:fill="${o.shade}"/>`,
    o.tabs && `<w:tabs>${o.tabs.map((t) => `<w:tab w:val="${t.val}" w:pos="${t.pos}"/>`).join('')}</w:tabs>`,
    `<w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 80}" w:line="${o.line ?? 264}" w:lineRule="${o.exact ? 'exact' : 'auto'}"/>`,
    (o.left || o.hanging || o.right) && `<w:ind w:left="${o.left || 0}"${o.right ? ` w:right="${o.right}"` : ''}${o.hanging ? ` w:hanging="${o.hanging}"` : ''}/>`,
    o.align && `<w:jc w:val="${o.align}"/>`].filter(Boolean).join('');
  return `<w:p><w:pPr>${pr}</w:pPr>${Array.isArray(runs) ? runs.join('') : runs}</w:p>`;
}
const tab = '<w:r><w:tab/></w:r>';

/** PNG width and height, from its header (Word needs the size of each picture). */
function pngSize(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}
/** An inline picture fitted into maxW x maxH points. */
function picture(rid, id, name, size, maxW, maxH) {
  const k = Math.min(maxW / size.w, maxH / size.h), cx = Math.round(size.w * k * 12700), cy = Math.round(size.h * k * 12700);
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="${name}"/>`
    + '<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>'
    + '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    + `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>`
    + `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>`
    + '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
}
/** A borderless table: rows of cells, each cell { xml, w (twips), shade, align }. Lines between rows when `lines`. */
function table(rows, { widths, lines = false } = {}) {
  const b = (side) => `<w:${side} w:val="${lines && (side === 'insideH' || side === 'bottom') ? 'single' : 'nil'}" w:sz="4" w:space="0" w:color="${C.line}"/>`;
  // (table and cell properties go in the order the Word format sets: width, indent, borders, layout, margins)
  return `<w:tbl><w:tblPr><w:tblW w:w="${TEXT_W}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/>`
    + '<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr>'
    + `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`
    + rows.map((cells) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells.map((c, k) => `<w:tc><w:tcPr><w:tcW w:w="${widths[k]}" w:type="dxa"/>${c.valign ? `<w:vAlign w:val="${c.valign}"/>` : ''}</w:tcPr>${c.xml || para('', { after: 0 })}</w:tc>`).join('')}</w:tr>`).join('')
    + '</w:tbl>';
}

/**
 * A padded box (one table cell): the PDF's day band and exercise box. o: indent (twips from the text's left edge), fill,
 * edge (a thick left edge: { color, size }), line (a thin outline colour), pad { top, left, bottom, right } in twips.
 * A short gap follows it, so two boxes in a row stay apart (Word joins tables that touch).
 */
function box(inner, o = {}) {
  const w = TEXT_W - (o.indent || 0), pad = { top: 120, left: 200, bottom: 120, right: 200, ...o.pad };
  const side = (s) => (s === 'left' && o.edge ? `<w:left w:val="single" w:sz="${o.edge.size || 24}" w:space="0" w:color="${o.edge.color}"/>`
    : o.line ? `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="${o.line}"/>` : `<w:${s} w:val="nil"/>`);
  return `<w:tbl><w:tblPr><w:tblW w:w="${w}" w:type="dxa"/>${o.indent ? `<w:tblInd w:w="${o.indent}" w:type="dxa"/>` : ''}<w:tblLayout w:type="fixed"/></w:tblPr>`
    + `<w:tblGrid><w:gridCol w:w="${w}"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>`
    + `<w:tcBorders>${['top', 'left', 'bottom', 'right'].map(side).join('')}</w:tcBorders><w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>`
    + `<w:tcMar>${['top', 'left', 'bottom', 'right'].map((s) => `<w:${s} w:w="${pad[s]}" w:type="dxa"/>`).join('')}</w:tcMar><w:vAlign w:val="center"/></w:tcPr>`
    + `${inner}</w:tc></w:tr></w:tbl>` + para('', { after: 0, line: o.gap ?? 120, exact: true });
}

/** The course as a .docx file (a Buffer). `fields`: what to show, as for the PDF; left out shows everything. */
export async function courseDocx(course, { fields = PDF_FIELDS } = {}) {
  const has = (k) => fields.includes(k);
  const body = [], media = [];
  const addImage = (file, name) => {
    try { const buf = fs.readFileSync(file), size = pngSize(buf); if (!size) return null; media.push({ name, buf }); return { rid: `rIdImg${media.length}`, size }; } catch { return null; }
  };

  // --- logos: Hazdemy left, IBM right, at the very top of the first page (in its own header, as in the PDF's logo strip) ---
  let firstHeader = '';
  if (has('logos')) {
    const left = addImage(path.join(LOGO_DIR, 'hazdemy.png'), 'hazdemy.png'), right = addImage(path.join(LOGO_DIR, 'ibm.png'), 'ibm.png');
    if (left || right) {
      firstHeader = table([[
        { xml: para(left ? picture(left.rid, 1, 'Hazdemy', left.size, 150, 42) : '', { after: 0 }), valign: 'center' },
        { xml: para(right ? picture(right.rid, 2, 'IBM', right.size, 150, 42) : '', { after: 0, align: 'right' }), valign: 'center' }
      ]], { widths: [TEXT_W / 2, TEXT_W / 2] });
    }
  }

  // --- title band: edge to edge across the page, a brand-red rule underneath (one shaded cell, like the PDF's band) ---
  const meta = [has('code') && course.code, has('status') && course.status, has('platform') && course.platform].filter(Boolean).join('   ·   ');
  const BAND_W = PAGE.w + PAGE.side; // a little wider than the page: Word trims a full-width table short of the right edge
  const inBand = { left: PAGE.side, right: PAGE.side * 2 }; // the band spans the page; its text lines up with the page margins
  const bandXml = para(run('HAZDEMY · LEARNING SERVICES', { b: true, color: C.accent, size: 8, spacing: 24 }), { ...inBand, after: 80 })
    + para(run(course.name || 'Untitled course', { b: true, color: C.ink, size: (course.name || '').length > 80 ? 16 : 20 }), { ...inBand, after: 140, line: 240 })
    + para(run(meta, { b: true, color: C.ink2, size: 9.5 }), { ...inBand, after: 0 });
  body.push(`<w:tbl><w:tblPr><w:tblW w:w="${BAND_W}" w:type="dxa"/><w:tblInd w:w="${-PAGE.side}" w:type="dxa"/>`
    + '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders><w:tblLayout w:type="fixed"/>'
    + `<w:tblCellMar><w:top w:w="560" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="420" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr>`
    + `<w:tblGrid><w:gridCol w:w="${BAND_W}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="${BAND_W}" w:type="dxa"/>`
    + `<w:tcBorders><w:bottom w:val="single" w:sz="24" w:space="0" w:color="${C.accent}"/></w:tcBorders>`
    + `<w:shd w:val="clear" w:color="auto" w:fill="${C.band}"/><w:tcMar><w:top w:w="560" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="420" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tcMar></w:tcPr>${bandXml}</w:tc></w:tr></w:tbl>`);
  body.push(para('', { after: 280 }));

  // --- details: two label/value pairs a row ---
  const dur = [course.duration !== '' && course.duration != null && `${course.duration} day${+course.duration === 1 ? '' : 's'}`, course.hours && `${course.hours} hours`].filter(Boolean).join(' · ');
  const facts = [['Course code', course.code, 'code'], ['IBM course codes', course.ibmCode, 'ibmCode'], ['Vendor', course.vendor, 'vendor'], ['Platform', course.platform, 'platform'], ['Product', course.product, 'product'], ['Portfolio', course.portfolio, 'portfolio'],
    ['Modality', course.delivery, 'delivery'], ['Duration', dur, 'duration'], ['Skill level', course.skill, 'skill'], ['Status', course.status, 'status'], ['Instructors', (course.instructors || []).join(', '), 'instructors'], ['Max students', course.maxStudents, 'maxStudents']]
    .filter(([, v, k]) => has(k) && v !== '' && v != null && String(v).trim());
  if (facts.length) {
    const cell = ([label, v]) => ({ xml: para(run(label.toUpperCase(), { b: true, color: C.muted, size: 7.5, spacing: 12 }), { after: 20 }) + para(run(String(v), { color: C.ink, size: 10 }), { after: 0 }) });
    const rows = [];
    for (let k = 0; k < facts.length; k += 2) rows.push([cell(facts[k]), facts[k + 1] ? cell(facts[k + 1]) : {}]);
    body.push(table(rows, { widths: [TEXT_W / 2, TEXT_W / 2] }));
    body.push(para('', { after: 280, borderBottom: { color: C.line, size: 6 } })); // one light rule under the details, as in the PDF
  }

  // --- sections: a short red bar beside the heading ---
  // the bar is a thin shaded run in a smaller size, so it is about as tall as the heading's capitals (as in the PDF)
  const section = (title) => body.push(para([run(' ', { shade: C.accent, size: 9 }), run('  ', { size: 13 }), run(title, { b: true, color: C.ink, size: 13 })], { before: 240, after: 120, keepNext: true }));
  const rich = (value) => {
    const blocks = richBlocks(value);
    blocks.forEach((b, k) => {
      const last = k === blocks.length - 1; // the last line carries the space before the next section (no empty spacer line)
      const runs = b.runs.map((r) => run(r.text, { b: r.b || b.type === 'h', i: r.i, u: r.u, color: b.type === 'h' ? C.ink : C.ink2, size: b.type === 'h' ? 11 : 10 }));
      // bullet marker 3 pt in, text 16 pt in (one more step for each nested list), as the PDF draws them
      const left = 320 + 280 * (b.level - 1);
      if (b.type === 'li') body.push(para([run(b.marker, { color: C.accent, size: 10 }), tab, ...runs], { left, hanging: 260, after: last ? 160 : 40, tabs: [{ val: 'left', pos: left }] }));
      else body.push(para(runs, { before: b.type === 'h' ? 80 : 0, after: b.type === 'h' ? 60 : last ? 160 : 100, keepNext: b.type === 'h' }));
    });
  };
  // the description keeps its own line breaks, with no gap between them (as in the PDF)
  if (has('description') && course.description) { section('Course description'); body.push(para(run(String(course.description).replace(/\n{2,}/g, '\n').trim(), { color: C.ink2, size: 10 }), { after: 200, line: 288 })); }
  if (has('objectives') && course.objectives) { section('What you’ll learn'); rich(course.objectives); }
  if (has('persona') && course.persona) { section('Who it’s for'); rich(course.persona); }
  if (has('prereqs') && course.prereqs) { section('Prerequisites'); rich(course.prereqs); }

  // --- outline: days > lessons > notes ---
  const lessons = has('outline') ? course.lessons || [] : [], times = has('lessonTimes');
  if (has('outline') && !lessons.length && course.topics) { section('Course topics'); rich(course.topics); }
  if (lessons.length) {
    const total = lessons.reduce((a, l) => a + (+l.mins || 0), 0), days = new Set(lessons.map((l) => l.day).filter(Boolean)).size;
    section('Course outline');
    body.push(para(run([days && `${days} days`, `${lessons.length} lessons`, times && total && fmtMins(total)].filter(Boolean).join(' · '), { color: C.muted, size: 9 }), { after: 120, keepNext: true }));
    const rightTab = [{ val: 'right', pos: TEXT_W }];
    let day = null;
    lessons.forEach((l, i) => {
      if ((l.day || '') !== (day || '') && l.day) {
        day = l.day;
        const [, tag, name] = l.day.match(DAY) || [null, '', l.day];
        // the day band: a padded tinted bar with the "DAY 1" tag in white on brand red
        body.push(para('', { after: 0, line: 120, exact: true, keepNext: true }));
        body.push(box(para([tag && run(` ${tag.toUpperCase()} `, { b: true, color: 'FFFFFF', size: 8.5, spacing: 10, shade: C.accent }), tag && run('   ', { size: 11 }), run(name || l.day, { b: true, color: C.accent, size: 11 })].filter(Boolean),
          { after: 0, keepNext: true }), { fill: C.soft, pad: { top: 110, bottom: 110, left: 200, right: 200 }, gap: 60 }));
      } else if (!l.day) day = null;
      const parts = noteParts(l.article).filter((p) => (p.kind === 'head' || p.kind === 'point' ? has('notes') : has('exercises')));
      const time = times && l.mins ? [tab, run(fmtMins(l.mins), { color: C.muted, size: 9 })] : [];
      // lesson title: with days, a plain bold title (titles carry their own numbers, "1. Introduction"), its notes 14 pt in;
      // without days, a small red bullet
      const ind = 280;
      const head = days ? [run(l.title, { b: true, color: C.ink, size: 11 })] : [run('•', { b: true, color: C.accent, size: 10 }), tab, run(l.title, { color: C.ink, size: 10 })];
      if (!(days && repeatsDay(l.title, l.day))) body.push(para([...head, ...time], // a title that only repeats its day band isn't shown again
        { left: days ? 0 : ind, hanging: days ? 0 : ind, before: days ? 160 : 20, after: parts.length ? 60 : 40, keepNext: parts.length > 0, tabs: days ? rightTab : [{ val: 'left', pos: ind }, ...rightTab] }));
      for (const p of parts) {
        if (p.kind === 'head') body.push(para(run(p.text, { b: true, color: C.ink, size: 10 }), { left: ind, before: 60, after: 30, keepNext: true }));
        else if (p.kind === 'point') {
          const left = ind + (p.level === 2 ? 280 : 0) + 220;
          body.push(para([run(p.level === 2 ? '◦' : '•', { color: C.accent, size: 10 }), tab, ...(leadTerm(p.text) ? [run(leadTerm(p.text)[0], { b: true, color: C.ink, size: 9.5 }), run(leadTerm(p.text)[1], { color: C.ink2, size: 9.5 })] : [run(p.text, { color: C.ink2, size: 9.5 })])], { left, hanging: 220, after: 30, tabs: [{ val: 'left', pos: left }] }));
        } else {
          // exercise box: padded, light orange with a thin outline and a thick orange left edge; title, then its details
          const inner = para([run(p.label.toUpperCase() + '   ', { b: true, color: C.warnInk, size: 10 }), run(p.title, { b: true, color: C.ink, size: 10 })], { after: p.details.length ? 60 : 0 })
            + p.details.map((d, k) => para([d.label && run(d.label + ': ', { b: true, color: C.warnInk, size: 9.5 }), run(d.text, { color: C.ink2, size: 9.5 })].filter(Boolean),
              { after: k === p.details.length - 1 ? 0 : 40 })).join('');
          body.push(para('', { after: 0, line: 80, exact: true }));
          body.push(box(inner, { indent: ind, fill: C.warnSoft, edge: { color: C.warn, size: 36 }, line: 'FFD3BE', pad: { top: 180, bottom: 180, left: 240, right: 200 }, gap: 160 }));
        }
      }
    });
  }

  // --- footer: course on the left, page number on the right ---
  // a page-number field, in the footer's small grey text
  const fpr = `<w:rPr><w:color w:val="${C.muted}"/><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr>`;
  const field = (code) => `<w:r>${fpr}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${fpr}<w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r>${fpr}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${fpr}<w:t>1</w:t></w:r><w:r>${fpr}<w:fldChar w:fldCharType="end"/></w:r>`;
  const small = { color: C.muted, size: 8 };
  const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">`
    + para([run(`Hazdemy  ·  ${course.code || ''}  ·  ${course.name || ''}`, small), tab, run('Page ', small), field('PAGE'), run(' of ', small), field('NUMPAGES')],
      { tabs: [{ val: 'right', pos: TEXT_W }], after: 0, borderTop: { color: C.line, size: 4 } })
    + '</w:ftr>';

  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
  // the first page has its own header holding the logos (later pages have none); every page has the footer
  const header = firstHeader && `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}>${firstHeader}${para('', { after: 0, line: 120 })}</w:hdr>`;
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}>`
    + `<w:body>${body.join('')}<w:sectPr>${header ? '<w:headerReference w:type="first" r:id="rIdHeader1"/>' : ''}<w:footerReference w:type="default" r:id="rIdFooter"/>`
    + `${header ? '<w:footerReference w:type="first" r:id="rIdFooter"/>' : ''}<w:pgSz w:w="${PAGE.w}" w:h="${PAGE.h}"/>`
    + `<w:pgMar w:top="${PAGE.top}" w:right="${PAGE.side}" w:bottom="${PAGE.bottom}" w:left="${PAGE.side}" w:header="300" w:footer="567" w:gutter="0"/>${header ? '<w:titlePg/>' : ''}</w:sectPr></w:body></w:document>`;
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    + '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:eastAsia="Segoe UI" w:cs="Segoe UI"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>'
    + '<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
    + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
    + '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
    + '</w:styles>';
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');

  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'
    + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
    + (header ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : '')
    + '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
    + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>');
  zip.file('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
    + `<dc:title>${esc(`${course.code || ''} – ${course.name || ''}`)}</dc:title><dc:subject>Course outline</dc:subject><dc:creator>Hazdemy</dc:creator>`
    + `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`);
  zip.file('word/document.xml', document);
  zip.file('word/styles.xml', styles);
  zip.file('word/footer1.xml', footer);
  if (header) {
    zip.file('word/header1.xml', header);
    zip.file('word/_rels/header1.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + media.map((m, k) => `<Relationship Id="rIdImg${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('') + '</Relationships>');
  }
  zip.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    + '<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
    + (header ? '<Relationship Id="rIdHeader1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' : '')
    + '</Relationships>');
  for (const m of media) zip.file(`word/media/${m.name}`, m.buf);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}
