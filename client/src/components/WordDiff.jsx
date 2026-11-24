/* Word-by-word differences between a saved text and the same text in an imported file. */

const tokens = (s) => String(s ?? '').match(/\S+|\s+/g) || [];

/**
 * Marks each word of `from` (saved) and `to` (file) as the same in both, or only in one of them.
 * Returns { from: [{ t, kind: 'same' | 'del' }], to: [{ t, kind: 'same' | 'add' }] }; spaces are kept as they are.
 */
export function diffWords(from, to) {
  const a = tokens(from), b = tokens(to);
  const aw = a.map((t, i) => [t, i]).filter(([t]) => /\S/.test(t)), bw = b.map((t, i) => [t, i]).filter(([t]) => /\S/.test(t));
  const n = aw.length, m = bw.length;
  // longest common run of words (very long texts fall back to "all different", which never happens in practice)
  if (n * m > 9e6) return { from: a.map((t) => ({ t, kind: /\S/.test(t) ? 'del' : 'same' })), to: b.map((t) => ({ t, kind: /\S/.test(t) ? 'add' : 'same' })) };
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = aw[i][0] === bw[j][0] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const sameA = new Set(), sameB = new Set();
  for (let i = 0, j = 0; i < n && j < m;) {
    if (aw[i][0] === bw[j][0]) { sameA.add(aw[i][1]); sameB.add(bw[j][1]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  return {
    from: a.map((t, i) => ({ t, kind: !/\S/.test(t) || sameA.has(i) ? 'same' : 'del' })),
    to: b.map((t, i) => ({ t, kind: !/\S/.test(t) || sameB.has(i) ? 'same' : 'add' }))
  };
}

/** One side of a difference: matching words in green, words only on this side in red (struck through on the saved side). */
export function DiffSide({ parts }) {
  return <span className="wd">{parts.map((p, i) => (p.kind === 'same' ? (/\S/.test(p.t) ? <span key={i} className="wd-same">{p.t}</span> : p.t) : <span key={i} className={`wd-${p.kind}`}>{p.t}</span>))}</span>;
}

/**
 * Only the changed words, with a few words around each change: "… decision modeling [concepts → conceptsss]".
 * Short values (under `full` characters) show whole.
 */
export function DiffSnippet({ from, to, context = 4, full = 120 }) {
  if (String(from).length + String(to).length < full) {
    return <><s>{from || 'empty'}</s> → <span className="wd-add">{to}</span></>;
  }
  const d = diffWords(from, to);
  const words = (list) => list.filter((p) => /\S/.test(p.t));
  const fw = words(d.from), tw = words(d.to);
  // walk both sides together: matching words advance both, changed words collect into one change
  const out = [];
  let i = 0, j = 0, shownTail = -1;
  while (i < fw.length || j < tw.length) {
    if (i < fw.length && j < tw.length && fw[i].kind === 'same' && tw[j].kind === 'same') { i++; j++; continue; }
    const del = [], add = [];
    while (i < fw.length && fw[i].kind === 'del') del.push(fw[i++].t);
    while (j < tw.length && tw[j].kind === 'add') add.push(tw[j++].t);
    if (!del.length && !add.length) { i++; j++; continue; }
    const start = Math.max(shownTail + 1, j - add.length - context), before = tw.slice(start, j - add.length).map((p) => p.t).join(' ');
    const after = tw.slice(j, j + context).filter((p) => p.kind === 'same').map((p) => p.t).join(' ');
    out.push({ gap: start > shownTail + 1 || (out.length === 0 && start > 0), before, del: del.join(' '), add: add.join(' '), after });
    shownTail = j + context - 1;
    if (out.length >= 4) break;
  }
  if (!out.length) return <span className="note">Only spacing differs</span>;
  return (
    <span className="wd-snip">{out.map((c, k) => (
      <span key={k}>{c.gap && '… '}{c.before && <span className="wd-same">{c.before} </span>}{c.del && <span className="wd-del">{c.del}</span>}{c.del && c.add && ' '}{c.add && <span className="wd-add">{c.add}</span>}{c.after && <span className="wd-same"> {c.after}</span>}{' '}</span>
    ))}{(i < fw.length || j < tw.length) && '…'}</span>
  );
}
