// Meeting backgrounds for the live classroom: the camera picture with the room behind the person blurred or replaced
// by an image (a Hazdemy design from Brand Assets, an uploaded brand background, or the person's own picture).
// Everything runs in this browser: MediaPipe's selfie segmenter finds the person in each frame, a canvas puts the
// person in front of the new background, and the canvas becomes the video track sent to the class.
// The segmenter (WebAssembly) and its model are served by ATLAS itself; nothing is fetched from elsewhere.
import loaderUrl from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import binaryUrl from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';

// the accurate model (hair, face, body, clothes; 16 MB, fetched once and cached), or the small one if that won't load
const MODELS = [{ url: '/mediapipe/selfie_multiclass_256x256.tflite', bgFirst: true }, { url: '/mediapipe/selfie_segmenter.tflite', bgFirst: false }];
const MAX_W = 1280, FPS = 24; // the picture sent is the camera's own size (no resizing to blur the face), up to HD 1280 wide

let segmenterP = null;
/** One segmenter for the page, made the first time a background is chosen (about a second). */
function segmenter() {
  segmenterP ||= (async () => {
    const { ImageSegmenter } = await import('@mediapipe/tasks-vision');
    const files = { wasmLoaderPath: loaderUrl, wasmBinaryPath: binaryUrl };
    const make = (m, delegate) => ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: m.url, delegate }, runningMode: 'VIDEO', outputCategoryMask: false, outputConfidenceMasks: true })
      .then((seg) => ({ seg, bgFirst: m.bgFirst }));
    for (const m of MODELS) for (const d of ['GPU', 'CPU']) { try { return await make(m, d); } catch { /* next */ } }
    throw new Error('No background model could be loaded');
  })();
  segmenterP.catch(() => { segmenterP = null; });
  return segmenterP;
}
export const backgroundsSupported = () => typeof OffscreenCanvas !== 'undefined' || typeof HTMLCanvasElement.prototype.captureStream === 'function';

const loadImage = (src) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
/** Draw `img` to fill w × h, cropping the edges (like CSS object-fit: cover). */
function coverRect(iw, ih, w, h) {
  const k = Math.max(w / iw, h / ih), dw = iw * k, dh = ih * k;
  return [(w - dw) / 2, (h - dh) / 2, dw, dh];
}
function cover(ctx, img, w, h) {
  const iw = img.videoWidth || img.naturalWidth || img.width, ih = img.videoHeight || img.naturalHeight || img.height;
  if (!iw || !ih) return;
  ctx.drawImage(img, ...coverRect(iw, ih, w, h));
}
// how sure (0–1) the model must be that a point is the person: below LO it's background, above HI fully the person
const LO = 0.4, HI = 0.8;

/**
 * Which points belong to the person: the big shapes the model is fairly sure of (you, and anyone beside you), with
 * stray specks of the room dropped (any shape under a fifth the size of the biggest).
 */
function mainShape(d, w, h, inverse, cache) {
  const n = w * h;
  if (!cache.lab || cache.lab.length !== n) { cache.lab = new Int32Array(n); cache.keep = new Uint8Array(n); cache.stack = new Int32Array(n); }
  const lab = cache.lab, keep = cache.keep, stack = cache.stack;
  lab.fill(0); keep.fill(0);
  const on = (i) => (inverse ? 1 - d[i] : d[i]) > 0.3;
  const sizes = [0];
  for (let s = 0; s < n; s++) {
    if (lab[s] || !on(s)) continue;
    const id = sizes.length; let top = 0, size = 0;
    stack[top++] = s; lab[s] = id;
    while (top) {
      const i = stack[--top]; size++;
      const x = i % w, y = (i / w) | 0;
      if (x > 0 && !lab[i - 1] && on(i - 1)) { lab[i - 1] = id; stack[top++] = i - 1; }
      if (x < w - 1 && !lab[i + 1] && on(i + 1)) { lab[i + 1] = id; stack[top++] = i + 1; }
      if (y > 0 && !lab[i - w] && on(i - w)) { lab[i - w] = id; stack[top++] = i - w; }
      if (y < h - 1 && !lab[i + w] && on(i + w)) { lab[i + w] = id; stack[top++] = i + w; }
    }
    sizes.push(size);
  }
  const big = Math.max(...sizes);
  const least = Math.max(big * 0.2, n * 0.03); // and never a small patch on its own (when you're out of the picture)
  for (let i = 0; i < n; i++) if (lab[i] && sizes[lab[i]] >= least) keep[i] = 1;
  return keep;
}

/** Average of each point's neighbourhood (a (2r+1)² box), in place of `src` into `out`; `tmp` is scratch. */
function boxBlur(src, out, tmp, w, h, r) {
  for (let y = 0; y < h; y++) { // rows
    const o = y * w; let sum = 0;
    for (let x = -r; x <= r; x++) sum += src[o + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[o + x] = sum;
      sum += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
    }
  }
  const k = 1 / ((2 * r + 1) * (2 * r + 1));
  for (let x = 0; x < w; x++) { // columns
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum * k;
      sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
}

/**
 * The model's rough outline (p), snapped to the real edges of the camera picture (I): a guided filter (He et al.).
 * Where the picture has an edge (hair against the wall, a shoulder) the outline follows it; elsewhere it stays smooth.
 */
function guided(I, p, w, h, r, eps, c) {
  const n = w * h;
  if (!c.gf || c.gf.n !== n) {
    const f = () => new Float32Array(n);
    c.gf = { n, Ip: f(), II: f(), mI: f(), mP: f(), mIp: f(), mII: f(), a: f(), b: f(), q: f(), t: f() };
  }
  const g = c.gf;
  for (let i = 0; i < n; i++) { g.Ip[i] = I[i] * p[i]; g.II[i] = I[i] * I[i]; }
  boxBlur(I, g.mI, g.t, w, h, r); boxBlur(p, g.mP, g.t, w, h, r);
  boxBlur(g.Ip, g.mIp, g.t, w, h, r); boxBlur(g.II, g.mII, g.t, w, h, r);
  for (let i = 0; i < n; i++) {
    const v = g.mII[i] - g.mI[i] * g.mI[i], cv = g.mIp[i] - g.mI[i] * g.mP[i];
    g.a[i] = cv / (v + eps); g.b[i] = g.mP[i] - g.a[i] * g.mI[i];
  }
  boxBlur(g.a, g.Ip, g.t, w, h, r); boxBlur(g.b, g.II, g.t, w, h, r); // reuse the buffers for the averaged a and b
  for (let i = 0; i < n; i++) g.q[i] = g.Ip[i] * I[i] + g.II[i];
  return g.q;
}

/**
 * The camera with a background: `track` (the camera) in, `.track` (the picture to send) out.
 * bg: { kind: 'blur', amount } or { kind: 'image', src } (any image URL, including data: and blob:).
 */
export class BackgroundProcessor {
  constructor(track, bg) {
    this.input = track;
    this.video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, autoplay: true });
    this.video.srcObject = new MediaStream([track]);
    this.video.play().catch(() => {});
    this.out = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
    this.g = this.out.getContext('2d');
    this.person = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
    this.pg = this.person.getContext('2d');
    this.mask = document.createElement('canvas');
    this.mg = this.mask.getContext('2d');
    // the outline is refined at a middle size (about 480 wide): sharp enough for hair, light enough for every frame
    this.work = document.createElement('canvas');
    this.wg = this.work.getContext('2d', { willReadFrequently: true });
    // the model looks at a square around the person (found in the last frame), not the whole wide picture squeezed:
    // more detail on the person and no squeezing, so a cleaner edge
    this.crop = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
    this.cg = this.crop.getContext('2d');
    this.box = null; // { x, y, w, h } in camera pixels
    this.alpha = document.createElement('canvas');
    this.ag = this.alpha.getContext('2d');
    this.ready = false;
    this.failed = false;
    this.track = this.out.captureStream(FPS).getVideoTracks()[0];
    this.track.contentHint = 'motion';
    this.setBackground(bg);
    segmenter().then((s) => { this.seg = s.seg; this.bgFirst = s.bgFirst; this.ready = true; }, (e) => { this.failed = true; console.warn('Background effects unavailable:', e); });
    // a timer, not requestAnimationFrame, so the picture keeps going when the tab is in the background
    this.timer = setInterval(() => this.frame(), 1000 / FPS);
  }

  async setBackground(bg) {
    this.bg = bg;
    this.image = null;
    if (bg?.kind === 'image' && bg.src) {
      try { const img = await loadImage(bg.src); if (this.bg === bg) this.image = img; } catch { /* drawn as blur until it loads */ }
    }
  }

  frame() {
    const v = this.video, g = this.g;
    if (v.readyState < 2 || !v.videoWidth) return;
    // the picture is exactly the camera's size, so the face is never stretched or squeezed
    const k = Math.min(1, MAX_W / v.videoWidth), W = Math.round(v.videoWidth * k), H = Math.round(v.videoHeight * k);
    if (this.out.width !== W || this.out.height !== H) { this.out.width = this.person.width = W; this.out.height = this.person.height = H; }
    g.imageSmoothingQuality = 'high';
    let conf = null;
    if (this.ready && !this.failed) {
      try {
        const vw = v.videoWidth, vh = v.videoHeight;
        const box = this.box || { x: 0, y: 0, w: vw, h: vh }; // nobody found yet: the whole picture
        this.used = box;
        this.cg.fillStyle = '#000'; this.cg.fillRect(0, 0, 256, 256);
        this.cg.drawImage(v, box.x, box.y, box.w, box.h, 0, 0, 256, 256);
        const r = this.seg.segmentForVideo(this.crop, performance.now());
        const m = r.confidenceMasks?.[0];
        if (m) { conf = { data: m.getAsFloat32Array(), w: m.width, h: m.height, inverse: this.bgFirst }; }
        r.confidenceMasks?.forEach((x) => x.close?.());
        r.close?.();
      } catch (e) { this.failed = true; console.warn('Background effects stopped:', e); }
    }
    // not ready (or no segmenter on this computer): the plain camera picture
    if (!conf) { g.filter = 'none'; cover(g, v, W, H); return; }

    // 1. the model's rough outline (256 × 256): how sure it is that each point is the person, with stray specks of
    //    the room dropped and a little of the last frame blended in so the edge doesn't flicker
    if (this.mask.width !== conf.w || this.mask.height !== conf.h) {
      this.mask.width = conf.w; this.mask.height = conf.h;
      this.maskData = this.mg.createImageData(conf.w, conf.h); this.prev = new Float32Array(conf.w * conf.h);
    }
    const px = this.maskData.data, d = conf.data, prev = this.prev, n = d.length;
    const keep = mainShape(d, conf.w, conf.h, conf.inverse, this);
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const p = conf.inverse ? 1 - d[i] : d[i]; // the accurate model gives "background", so the person is the rest
      const a = prev[i] = prev[i] * 0.25 + (keep[i] ? p : 0) * 0.75;
      px[j] = px[j + 1] = px[j + 2] = a * 255; px[j + 3] = 255;
    }
    this.mg.putImageData(this.maskData, 0, 0);

    // 2. snap that outline to the camera picture's own edges at a middle size
    const ww = Math.min(480, W), wh = Math.round(H * ww / W), wn = ww * wh;
    if (this.work.width !== ww || this.work.height !== wh) {
      this.work.width = this.alpha.width = ww; this.work.height = this.alpha.height = wh;
      this.alphaData = this.ag.createImageData(ww, wh); this.I = new Float32Array(wn); this.P = new Float32Array(wn);
    }
    const wg = this.wg;
    wg.imageSmoothingEnabled = true; wg.imageSmoothingQuality = 'high';
    cover(wg, v, ww, wh);
    const cam = wg.getImageData(0, 0, ww, wh).data;
    // the mask covers the square the model looked at; everywhere else is background
    const sc = ww / v.videoWidth, u = this.used;
    wg.fillStyle = '#000'; wg.fillRect(0, 0, ww, wh);
    wg.drawImage(this.mask, u.x * sc, u.y * sc, u.w * sc, u.h * sc);
    const msk = wg.getImageData(0, 0, ww, wh).data;
    const I = this.I, P = this.P;
    for (let i = 0, j = 0; i < wn; i++, j += 4) { I[i] = (cam[j] * 0.299 + cam[j + 1] * 0.587 + cam[j + 2] * 0.114) / 255; P[i] = msk[j] / 255; }
    const q = guided(I, P, ww, wh, 4, 0.0004, this);
    const ad = this.alphaData.data;
    let x0 = ww, y0 = wh, x1 = -1, y1 = -1, count = 0;
    for (let i = 0, j = 3; i < wn; i++, j += 4) {
      let a = (q[i] - LO) / (HI - LO); // unsure points drop out; a firm, slightly soft edge
      a = a <= 0 ? 0 : a >= 1 ? 1 : a * a * (3 - 2 * a);
      ad[j] = a * 255;
      if (a > 0.5) { const x = i % ww, y = (i / ww) | 0; count++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    this.ag.putImageData(this.alphaData, 0, 0);
    this.track_(x0 / sc, y0 / sc, (x1 + 1) / sc, (y1 + 1) / sc, count / wn, v.videoWidth, v.videoHeight);

    // 3. the background
    g.save();
    if (this.bg?.kind === 'image' && this.image) { g.filter = 'none'; cover(g, this.image, W, H); }
    else { g.filter = `blur(${this.bg?.amount || 12}px)`; cover(g, v, W, H); }
    g.restore();
    // 4. the person, cut out along the refined edge, on top
    const pg = this.pg;
    pg.globalCompositeOperation = 'copy'; pg.filter = 'none';
    cover(pg, v, W, H);
    pg.globalCompositeOperation = 'destination-in'; pg.filter = 'blur(1px)';
    pg.imageSmoothingEnabled = true; pg.imageSmoothingQuality = 'high';
    pg.drawImage(this.alpha, 0, 0, W, H);
    pg.globalCompositeOperation = 'source-over'; pg.filter = 'none';
    g.drawImage(this.person, 0, 0);
  }

  /** Where to look next frame: a square around the person with room to move, eased so it doesn't jump. */
  track_(x0, y0, x1, y1, share, vw, vh) {
    if (share < 0.01) { this.box = null; return; } // nobody (or almost nothing): look at the whole picture again
    const side = Math.min(Math.max(vw, vh), Math.max(0.4 * vh, Math.max(x1 - x0, y1 - y0) * 1.3));
    const t = { x: (x0 + x1) / 2 - side / 2, y: Math.min((y0 + y1) / 2 - side / 2, y0 - side * 0.12), w: side, h: side };
    const b = this.box;
    this.box = b && b.w === b.h ? { x: b.x * 0.6 + t.x * 0.4, y: b.y * 0.6 + t.y * 0.4, w: b.w * 0.6 + t.w * 0.4, h: b.h * 0.6 + t.h * 0.4 } : t;
  }

  stop() {
    clearInterval(this.timer);
    this.track.stop();
    this.video.srcObject = null;
  }
}

// ---------- the choices ----------
/** The Hazdemy designs from Brand Assets (drawn with the person's name), as image URLs. */
export async function brandDesign(theme, name) {
  const { drawBackground } = await import('../components/BrandKit.jsx');
  const c = document.createElement('canvas');
  await drawBackground(c, { theme, name, subtitle: 'Hazdemy Learning Services', areas: true });
  return new Promise((ok) => c.toBlob((b) => ok(URL.createObjectURL(b)), 'image/jpeg', 0.9));
}
/** A picture the person chose: made smaller (1920 wide at most) so it can be kept in this browser. */
export async function ownPicture(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url), k = Math.min(1, 1920 / img.naturalWidth);
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}
const KEY = 'atlas-meet-background', OWN = 'atlas-meet-background-own';
/** The last choice, kept in this browser: { id } (none, blur-light, blur-strong, hz-light, hz-dark, own, or a brand asset id).
 *  Someone who hasn't picked one yet gets the Hazdemy light design. */
export const savedBackground = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { id: 'hz-light' }; } catch { return { id: 'hz-light' }; } };
export const saveBackground = (choice) => { try { localStorage.setItem(KEY, JSON.stringify(choice)); } catch { /* storage blocked */ } };
export const savedOwnPicture = () => { try { return localStorage.getItem(OWN) || ''; } catch { return ''; } };
export const saveOwnPicture = (dataUrl) => { try { localStorage.setItem(OWN, dataUrl); return true; } catch { return false; } };
