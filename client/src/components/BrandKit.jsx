import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { Field } from './ui.jsx';

/* ---------- Hazdemy brand kit: a personal meeting background and visiting card, drawn in the browser ---------- */

const HEAD = '"Space Grotesk", Inter, system-ui, sans-serif', BODY = 'Inter, system-ui, sans-serif';
const AREAS = [['AI', '#7C3AED', '#8B5CF6'], ['Data', '#8E1B1E', '#E0574F'], ['Sustainability', '#14A36B', '#14A36B'], ['Security', '#E5484D', '#E5484D'], ['Automation', '#F97A3C', '#F97A3C'], ['Infrastructure', '#0E8F8F', '#0E9F9F']];
const THEMES = {
  light: { bg: '#FAF6F4', line: '#EAD9D6', band: '#F4E8E6', disk: '#8E1B1E', core: '#520506', dot: '#8E1B1E', ink: '#2A0F10', muted: '#6B5551', logo: '/brand/hazdemy-logo.svg' },
  dark: { bg: '#120404', line: '#3B2222', band: null, disk: '#1F1414', core: '#520506', dot: '#E0574F', ink: '#FFFFFF', muted: '#D9C9C6', logo: '/brand/hazdemy-logo-white.svg' }
};
const ORANGE = '#E8A23B';

const images = new Map();
const loadImage = (src) => {
  if (!images.has(src)) images.set(src, new Promise((resolve, reject) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = () => { images.delete(src); reject(new Error('Couldn’t load ' + src)); }; im.src = src; }));
  return images.get(src);
};
const fontsReady = () => Promise.all([`700 40px ${HEAD}`, `600 40px ${HEAD}`, `400 20px ${BODY}`, `600 20px ${BODY}`].map((f) => document.fonts?.load(f).catch(() => null)));
const ring = (ctx, cx, cy, r, color, width = 1.5) => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); };
const disk = (ctx, cx, cy, r, color) => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); };
const cover = (ctx, im, w, h) => { const s = Math.max(w / im.width, h / im.height); ctx.drawImage(im, (w - im.width * s) / 2, (h - im.height * s) / 2, im.width * s, im.height * s); };

/** The orbit motif from the Hazdemy backgrounds: rings, a band, a disk, a dot and an orange arc around (cx, cy), scaled by k. */
function orbits(ctx, t, cx, cy, k) {
  ring(ctx, cx, cy, 820 * k, t.line, 1.5 * Math.max(k, 0.6));
  if (t.band) { ctx.beginPath(); ctx.arc(cx, cy, 620 * k, 0, Math.PI * 2); ctx.arc(cx, cy, 440 * k, 0, Math.PI * 2, true); ctx.fillStyle = t.band; ctx.fill(); }
  ring(ctx, cx, cy, 620 * k, t.line, 1.5 * Math.max(k, 0.6)); ring(ctx, cx, cy, 440 * k, t.line, 1.5 * Math.max(k, 0.6));
  disk(ctx, cx, cy, 260 * k, t.disk); disk(ctx, cx, cy, 140 * k, t.core);
  disk(ctx, cx + Math.cos(Math.PI * 1.28) * 620 * k, cy + Math.sin(Math.PI * 1.28) * 620 * k, 10 * k, t.dot);
  ctx.beginPath(); ctx.arc(cx, cy, 440 * k, Math.PI * 1.22, Math.PI * 1.45); ctx.strokeStyle = ORANGE; ctx.lineWidth = 5 * k; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt';
}

/** Meeting background, 1920 × 1080. `photo`: an uploaded background image used instead of the Hazdemy design. */
export async function drawBackground(canvas, { theme = 'light', name = '', subtitle = '', areas = true, photo = null }) {
  const W = 1920, H = 1080, t = THEMES[photo ? (theme === 'dark' ? 'dark' : 'light') : theme];
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  await fontsReady();
  ctx.clearRect(0, 0, W, H);
  if (photo) { cover(ctx, await loadImage(photo), W, H); }
  else {
    ctx.fillStyle = t.bg; ctx.fillRect(0, 0, W, H);
    ring(ctx, 0, 0, 300, t.line); orbits(ctx, t, 1860, 1080, 1);
    if (areas) {
      ctx.fillStyle = t.muted; ctx.font = `600 14px ${BODY}`; ctx.letterSpacing = '3.5px'; ctx.fillText('COURSE AREAS', 96, 767); ctx.letterSpacing = '0px';
      AREAS.forEach(([label, light, dark], i) => { const y = 795 + i * 35.6; disk(ctx, 102, y, 6, theme === 'dark' ? dark : light); ctx.fillStyle = t.ink; ctx.font = `400 19px ${BODY}`; ctx.textBaseline = 'middle'; ctx.fillText(label, 122, y + 1); ctx.textBaseline = 'alphabetic'; });
    }
    // at the logo's own proportions (672 × 180), never squeezed into a box of another shape
    { const logo = await loadImage(t.logo), lw = 420, lh = lw * (logo.naturalHeight || logo.height) / (logo.naturalWidth || logo.width); ctx.drawImage(logo, 84, 76, lw, lh); }
  }
  // name and line top-right (on a photo: a soft panel behind them so they read on any picture)
  ctx.textAlign = 'right';
  ctx.font = `700 34px ${HEAD}`; const nw = ctx.measureText(name).width; ctx.font = `400 19px ${BODY}`; const sw = ctx.measureText(subtitle).width;
  if (photo && (name || subtitle)) { const w = Math.max(nw, sw) + 56; ctx.fillStyle = theme === 'dark' ? 'rgba(18,4,4,.62)' : 'rgba(255,255,255,.78)'; ctx.beginPath(); ctx.roundRect(1824 - w + 28, 66, w, 108, 18); ctx.fill(); }
  ctx.fillStyle = t.ink; ctx.font = `700 34px ${HEAD}`; ctx.fillText(name, 1824, 120);
  ctx.fillStyle = t.muted; ctx.font = `400 19px ${BODY}`; ctx.fillText(subtitle, 1824, 154);
  ctx.textAlign = 'left';
}

/* Visiting card, 3.5 × 2 in at 300 dpi (1050 × 600), in Hazdemy branding on the nfolks card layout:
   front white with name, role, contact rows (icons on red tiles), the Hazdemy QR code, a soft grey wave, the logo and
   a dark / red band; back in Hazdemy red with the white logo over a large faint "H". */
// the Hazdemy palette (same as the app): maroon, deep maroon, ink, muted brown, blush, and the orange accent
const RED = '#8E1B1E', MAROON = '#6E1215', DEEP = '#520506', CHAR = '#2A0F10', INK = '#2A0F10', MUTED = '#6B5551', BLUSH = '#F4E8E6';
const ICONS = { // 24 × 24 outline icons, drawn white on the red tiles
  phone: 'M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z',
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M22 6l-10 7L2 6',
  web: 'M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z',
  globe: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z M2 12h20 M12 2a15.3 15.3 0 0 1 4 10a15.3 15.3 0 0 1-4 10a15.3 15.3 0 0 1-4-10a15.3 15.3 0 0 1 4-10z',
  pin: 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'
};
function tile(ctx, x, y, kind, size = 40) {
  const tg = ctx.createLinearGradient(x, y, x + size, y + size); tg.addColorStop(0, RED); tg.addColorStop(1, DEEP);
  ctx.fillStyle = tg; ctx.beginPath(); ctx.roundRect(x, y, size, size, size * 0.3); ctx.fill();
  const ic = size * 0.55; ctx.save(); ctx.translate(x + (size - ic) / 2, y + (size - ic) / 2); ctx.scale(ic / 24, ic / 24);
  ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff'; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const p = new Path2D(ICONS[kind]); if (kind === 'web') ctx.fill(p); else ctx.stroke(p);
  ctx.restore();
}
/** The QR image without its own white border (so it fills the frame), cached. */
let qrTrim = null;
function trimmedQr() {
  return (qrTrim ||= loadImage('/brand/hazdemy-qr.png').then((im) => {
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let minX = c.width, maxX = 0, minY = c.height, maxY = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 40 && d[i] + d[i + 1] + d[i + 2] < 600) { const p = i / 4, X = p % c.width, Y = (p - X) / c.width; if (X < minX) minX = X; if (X > maxX) maxX = X; if (Y < minY) minY = Y; if (Y > maxY) maxY = Y; }
    }
    if (maxX <= minX) return c;
    const out = document.createElement('canvas'); out.width = maxX - minX + 1; out.height = maxY - minY + 1;
    out.getContext('2d').drawImage(c, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }).catch((e) => { qrTrim = null; throw e; }));
}
/** The website's dotted globe: a soft glowing sphere of dots, two orbit arcs and a scatter of particles. */
function globe(ctx, cx, cy, r) {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ctx.save();
  // glow and sphere
  let g = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 1.9); g.addColorStop(0, 'rgba(232,162,59,.16)'); g.addColorStop(1, 'rgba(232,162,59,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2); ctx.fill();
  g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r); g.addColorStop(0, '#FFFBF8'); g.addColorStop(0.55, '#FBE1D6'); g.addColorStop(1, '#F1BFAE');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  // dots in staggered latitude rows (like the website), bigger and stronger toward the viewer, softer at the edge
  const k = r / 100, rows = Math.max(10, Math.round(r / 11)), tilt = 0.32;
  for (let i = 1; i < rows; i++) {
    const lat = -Math.PI / 2 + (i / rows) * Math.PI, ring = Math.cos(lat), n = Math.max(1, Math.round(rows * 2 * ring));
    for (let j = 0; j < n; j++) {
      const lon = (j + (i % 2) * 0.5) / n * Math.PI * 2 + 0.4;
      const x = Math.cos(lon) * ring, y = Math.sin(lat), z = Math.sin(lon) * ring;
      const y2 = y * Math.cos(tilt) - z * Math.sin(tilt), z2 = y * Math.sin(tilt) + z * Math.cos(tilt);
      if (z2 < 0.02) continue;
      ctx.globalAlpha = 0.45 + 0.55 * z2; ctx.fillStyle = '#D2602F';
      ctx.beginPath(); ctx.arc(cx + x * r * 0.96, cy + y2 * r * 0.96, (1.2 + 1.9 * Math.sqrt(z2)) * Math.max(1, k * 0.75), 0, Math.PI * 2); ctx.fill();
    }
  }
  // a dotted rim along the edge
  ctx.globalAlpha = 0.7; ctx.fillStyle = '#E08A66';
  const rim = Math.round(r * 0.55);
  for (let i = 0; i < rim; i++) { const t = (i / rim) * Math.PI * 2; ctx.beginPath(); ctx.arc(cx + Math.cos(t) * r * 1.01, cy + Math.sin(t) * r * 1.01, 1.6 * Math.max(1, k * 0.7), 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
  // orbit arcs with a dot at the end
  const arc = (rx, ry, rot, a0, a1, col) => {
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, rot, a0, a1); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.stroke();
    const ex = rx * Math.cos(a1), ey = ry * Math.sin(a1);
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(cx + ex * Math.cos(rot) - ey * Math.sin(rot), cy + ex * Math.sin(rot) + ey * Math.cos(rot), 4.5, 0, Math.PI * 2); ctx.fill();
  };
  arc(r * 1.35, r * 0.5, -0.9, -2.2, -0.35, RED);
  arc(r * 1.3, r * 0.45, 0.75, 1.2, 2.9, '#C2410C');
  // particle cloud around the sphere
  for (let i = 0; i < 260; i++) {
    const a = rnd() * Math.PI * 2, d = r * (1.05 + Math.pow(rnd(), 1.6) * 0.7), sq = 0.55 + rnd() * 0.3;
    ctx.globalAlpha = 0.25 + rnd() * 0.5; ctx.fillStyle = rnd() < 0.5 ? '#B4532A' : '#A3A04A';
    ctx.beginPath(); ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d * sq + (rnd() - 0.5) * 10, 0.8 + rnd() * 1.3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
/** The trimmed QR with its black modules recoloured deep maroon (the coloured logo in the middle is kept). */
let qrTint = null;
function tintedQr() {
  return (qrTint ||= trimmedQr().then((src) => {
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    const x = c.getContext('2d'); x.drawImage(src, 0, 0);
    const px = x.getImageData(0, 0, c.width, c.height), d = px.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx - mn < 40 && mx < 160) { const t = mx / 160; d[i] = Math.round(58 + (255 - 58) * t * t); d[i + 1] = Math.round(11 + (255 - 11) * t * t); d[i + 2] = Math.round(13 + (255 - 13) * t * t); }
    }
    x.putImageData(px, 0, 0); return c;
  }).catch((e) => { qrTint = null; throw e; }));
}
/** Shrinks the font until `text` fits `max` pixels. */
function fit(ctx, text, max, weight, size, family) { let s = size; do { ctx.font = `${weight} ${s}px ${family}`; s -= 1; } while (ctx.measureText(text).width > max && s > 18); }

export async function drawCard(canvas, side, { name = '', role = '', email = '', phone = '', location = '', website = '', qr = true }) {
  const W = 1050, H = 600;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  await fontsReady();
  if (side === 'back') {
    const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, RED); g.addColorStop(1, DEEP);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // the logo's own serif "H", large and faint behind the logo (like the big "n" on the nfolks card)
    // drawn as a font glyph (vector), so it stays sharp at any size
    ctx.save(); ctx.globalAlpha = 0.09; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = `700 820px Georgia, 'Times New Roman', serif`; ctx.fillText('H', W / 2, H + 60); ctx.restore();
    const logo = await loadImage('/brand/hazdemy-logo-white.svg'), w = 520, h = w * logo.height / logo.width;
    ctx.drawImage(logo, (W - w) / 2, 150, w, h);
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.font = `600 24px ${BODY}`; ctx.letterSpacing = '9px'; ctx.textAlign = 'center';
    ctx.fillText('LEARNING SERVICES', W / 2 + 4, 150 + h + 52);
    ctx.letterSpacing = '1px'; ctx.font = `500 21px ${BODY}`; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText([phone, website || 'www.hazdemy.com'].filter(Boolean).join('   •   '), W / 2, 560);
    ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
    return;
  }
  // white, with a maroon-to-gold bar along the top
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);
  const bar = ctx.createLinearGradient(0, 0, W, 0); bar.addColorStop(0, MAROON); bar.addColorStop(0.45, '#A5552A'); bar.addColorStop(0.8, '#D9AE55'); bar.addColorStop(1, '#F1D68C');
  ctx.fillStyle = bar; ctx.fillRect(0, 0, W, 10);
  // a twisting ribbon of dotted lines that comes out of the logo (bottom right) and flows left: the lines start together
  // at the logo's "H", cross over, then fan out wide at the left edge, with dots growing as they go and shading from
  // orange (top lines) to maroon (bottom lines)
  {
    const X0 = W - 62 - 250 + 24, Y0 = 535; // where the lines meet: inside the logo's "H"
    const base = (u) => (1 - u) * 478 + u * Y0 + 44 * Math.sin(2 * Math.PI * u) * (1 - 0.3 * u);
    const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
    const ORG = [242, 107, 29], MID = [200, 40, 30], MAR = [120, 16, 20];
    const L = 3; // lines run from -L to L
    for (let i = -L; i <= L; i++) {
      for (let x = 2 + (i + L) * 2.3; x < X0; ) {
        const u = x / X0, v = 1 - u; // u: 0 at the left edge, 1 at the logo
        const s = 22 * v * Math.cos(Math.PI * 0.9 * u); // wide at the left, a twist, then together at the logo
        const y = base(u) + i * s, pos = s === 0 ? 0 : (i * Math.sign(s)) / L; // -1 = top line, 1 = bottom line
        const c = pos < 0 ? mix(MID, ORG, -pos) : mix(MID, MAR, pos);
        const r = 0.7 + 1.9 * Math.pow(v, 1.4) * (0.75 + 0.25 * Math.abs(pos));
        ctx.globalAlpha = 0.22 + 0.3 * v;
        ctx.fillStyle = `rgb(${c})`; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        x += 4.5 + 8.5 * v;
      }
    }
    ctx.globalAlpha = 1;
  }
  // name, then the role in a maroon-to-orange gradient
  const rows = [['phone', phone], ['mail', email], ['globe', website], ['pin', location]].filter(([, v]) => v).slice(0, 4);
  const four = rows.length > 3, maxText = qr ? 640 : 900, top = four ? 140 : 160;
  ctx.fillStyle = INK; fit(ctx, name || 'Your name', maxText, 700, 54, HEAD); ctx.fillText(name || 'Your name', 70, top);
  if (role) {
    fit(ctx, role, maxText, 600, 31, HEAD);
    const sw = ctx.measureText(role).width, sg = ctx.createLinearGradient(70, 0, 70 + sw, 0); sg.addColorStop(0, RED); sg.addColorStop(1, '#C2410C');
    ctx.fillStyle = sg; ctx.fillText(role, 70, top + 50);
  }
  ctx.fillStyle = RED; ctx.fillRect(70, top + 72, 110, 5);
  // contact rows on round maroon tiles
  const step = four ? 52 : 58, y0 = top + (four ? 100 : 112);
  rows.forEach(([k, v], i) => {
    const y = y0 + i * step;
    tile(ctx, 70, y, k, 44);
    ctx.fillStyle = INK; fit(ctx, v, 560, 500, 28, HEAD); ctx.fillText(v, 134, y + 31);
  });
  // the QR code (in deep maroon) in a maroon-bordered tile, top right
  if (qr) {
    const qs = 254, qx = W - 60 - qs, qy = 64;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = RED; ctx.lineWidth = 5; ctx.beginPath(); ctx.roundRect(qx, qy, qs, qs, 26); ctx.fill(); ctx.stroke();
    const q = await tintedQr(), box = qs - 34, k = Math.min(box / q.width, box / q.height), qw = q.width * k, qh = q.height * k;
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(q, qx + (qs - qw) / 2, qy + (qs - qh) / 2, qw, qh);
  }
  // the logo, bottom right, where the ribbon starts
  const logo = await loadImage('/brand/hazdemy-logo.svg'), lw = 250, lh = lw * logo.height / logo.width, lx = W - 62 - lw, ly = H - 34 - lh;
  ctx.drawImage(logo, lx, ly, lw, lh);
}

/** A print PDF of the card: one 3.5 × 2 in page per side, each the 300 dpi drawing as a JPEG (no library needed). */
function cardPdf(canvases) {
  const enc = new TextEncoder(), parts = [], offsets = [];
  let len = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };
  const imgs = canvases.map((c) => {
    const bin = atob(c.toDataURL('image/jpeg', 0.95).split(',')[1]), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return { c, u };
  });
  const n = imgs.length, pageIds = imgs.map((_, i) => 3 + i * 3);
  push('%PDF-1.4\n');
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push(`<< /Type /Pages /Kids [${pageIds.map((p) => p + ' 0 R').join(' ')}] /Count ${n} >>`));
  imgs.forEach(({ c, u }, i) => {
    const p = pageIds[i], cs = 'q 252 0 0 144 0 0 cm /Im0 Do Q';
    obj(p, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 252 144] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`));
    obj(p + 1, () => push(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
    obj(p + 2, () => { push(`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${u.length} >>\nstream\n`); push(u); push('\nendstream'); });
  });
  const xref = len, total = 3 + n * 3;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) push(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
const saveBlob = (b, filename) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const download = (canvas, filename) => canvas.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, 'image/png');
const fileSafe = (s) => String(s || 'hazdemy').replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase();

/** One canvas preview that redraws when its inputs change. */
function Preview({ draw, deps, label, canvasRef }) {
  const own = useRef(null), ref = canvasRef || own;
  const [err, setErr] = useState('');
  useEffect(() => { let live = true; draw(ref.current).then(() => live && setErr('')).catch((e) => live && setErr(e.message)); return () => { live = false; }; }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return (<figure className="bk-prev"><canvas ref={ref} aria-label={label} role="img" />{err && <figcaption className="err">{err}</figcaption>}</figure>);
}

/**
 * The maker: a meeting background (Hazdemy light/dark, or an uploaded background with their name on it) and a visiting
 * card (front and back). `person`: { name, email, phone, location }. `backgrounds`: uploaded background images.
 */
export default function BrandKit({ person, backgrounds = [] }) {
  const [bg, setBg] = useState({ style: 'light', name: '', subtitle: 'Hazdemy Learning', areas: true });
  const [card, setCard] = useState({ name: '', role: 'Instructor', email: '', phone: '', location: '', website: 'www.hazdemy.com', qr: true });
  useEffect(() => {
    setBg((s) => ({ ...s, name: person?.name || '' }));
    setCard((s) => ({ ...s, name: person?.name || '', email: person?.email || '', phone: person?.phone || '' }));
  }, [person?.name, person?.email, person?.phone, person?.location]);
  const photo = backgrounds.find((a) => a.id === bg.style);
  const bgOpts = useMemo(() => ({ theme: photo ? 'light' : bg.style, name: bg.name, subtitle: bg.subtitle, areas: bg.areas, photo: photo ? photo.url : null }), [bg, photo]);
  const bgRef = useRef(null), frontRef = useRef(null), backRef = useRef(null);
  const setB = (k) => (v) => setBg((s) => ({ ...s, [k]: v })), setC = (k) => (v) => setCard((s) => ({ ...s, [k]: v }));
  const styles = [{ value: 'light', label: 'Hazdemy · light' }, { value: 'dark', label: 'Hazdemy · dark' }, ...backgrounds.map((a) => ({ value: a.id, label: a.title }))];
  return (
    <div className="bk">
      <section className="card bk-card">
        <div className="bk-head"><h2><Icon name="globe" small />Meeting background</h2><span className="note">1920 × 1080 PNG for Teams, Zoom or Webex</span></div>
        <div className="bk-body">
          <Preview canvasRef={bgRef} label="Meeting background preview" draw={(c) => drawBackground(c, bgOpts)} deps={[bgOpts]} />
          <div className="form bk-form">
            <Field id="bk-style" label="Design" type="select" hideEmpty options={styles} value={bg.style} onChange={setB('style')} />
            <Field id="bk-name" label="Name" value={bg.name} onChange={setB('name')} />
            <Field id="bk-sub" label="Line under the name" value={bg.subtitle} onChange={setB('subtitle')} placeholder="e.g. Hazdemy Learning" />
            {!photo && <label className="bk-check"><input type="checkbox" checked={bg.areas} onChange={(e) => setB('areas')(e.target.checked)} />Show “Course areas”</label>}
            <button type="button" className="btn primary" onClick={() => download(bgRef.current, `${fileSafe(bg.name)}-meeting-background-${fileSafe(photo ? photo.title : bg.style)}.png`)}><Icon name="download" small />Download background</button>
          </div>
        </div>
      </section>
      <section className="card bk-card">
        <div className="bk-head"><h2><Icon name="badge" small />Visiting card</h2><span className="note">3.5 × 2 in at 300 dpi: one print PDF (front and back), or each side as PNG, with the Hazdemy QR code</span></div>
        <div className="bk-body">
          <div className="bk-cards">
            <Preview canvasRef={frontRef} label="Visiting card, front" draw={(c) => drawCard(c, 'front', card)} deps={[card]} />
            <Preview canvasRef={backRef} label="Visiting card, back" draw={(c) => drawCard(c, 'back', card)} deps={[card.website, card.phone]} />
          </div>
          <div className="form bk-form">
            <label className="bk-check"><input id="bk-qr" type="checkbox" checked={card.qr} onChange={(e) => setC('qr')(e.target.checked)} />Show the Hazdemy QR code</label>
            <Field id="bk-cn" label="Name" value={card.name} onChange={setC('name')} />
            <Field id="bk-cr" label="Role" value={card.role} onChange={setC('role')} placeholder="e.g. Senior Instructor, Data & AI" />
            <Field id="bk-ce" label="Email" value={card.email} onChange={setC('email')} />
            <Field id="bk-cp" label="Phone" value={card.phone} onChange={setC('phone')} />
            <Field id="bk-cl" label="Location (optional)" value={card.location} onChange={setC('location')} placeholder="e.g. Chennai, India" />
            <Field id="bk-cw" label="Website" value={card.website} onChange={setC('website')} />
            <div className="bk-btns">
              <button type="button" className="btn primary" onClick={() => saveBlob(cardPdf([frontRef.current, backRef.current]), `${fileSafe(card.name)}-visiting-card.pdf`)}><Icon name="download" small />PDF (front + back)</button>
              <button type="button" className="btn" onClick={() => download(frontRef.current, `${fileSafe(card.name)}-visiting-card-front.png`)}><Icon name="download" small />Front PNG</button>
              <button type="button" className="btn" onClick={() => download(backRef.current, `${fileSafe(card.name)}-visiting-card-back.png`)}><Icon name="download" small />Back PNG</button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
