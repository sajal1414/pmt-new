import { useEffect, useRef, useState } from 'react';

/* Visual panel for the sign-in page: a flowing gradient (WebGL, with a CSS fallback), rotating quotes and arrow buttons. */
const SLIDES = [
  { chips: ['Course catalog', 'Live delivery'], quote: 'Plan your whole catalog, from pipeline to live, in one place.', by: 'Course catalog', role: 'Hazdemy for training teams' },
  { chips: ['Instructor matching', 'Scheduling'], quote: 'Match the right instructor to every batch in a few clicks.', by: 'Instructor matching', role: 'Skills, products and availability' },
  { chips: ['Excel import', 'Word outlines'], quote: 'Bring in catalogs from Excel and outlines from Word in seconds.', by: 'Excel & Word import', role: 'No copy and paste' },
];

const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS = `precision highp float;
uniform vec2 R;uniform float T;uniform vec2 M;
vec2 h2(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453)-.5;}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(dot(h2(i),f),dot(h2(i+vec2(1,0)),f-vec2(1,0)),u.x),mix(dot(h2(i+vec2(0,1)),f-vec2(0,1)),dot(h2(i+vec2(1,1)),f-vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
vec3 scene(vec2 uv){
  float asp=R.x/R.y;vec2 p=vec2(uv.x*asp,uv.y);float t=T*.14;
  vec2 q=vec2(fbm(p*1.2+vec2(0.,t)),fbm(p*1.2+vec2(5.2,-t*.9)));
  vec2 r=vec2(fbm(p*1.5+q*2.+vec2(1.7,9.2)+t*.7),fbm(p*1.5+q*2.+vec2(8.3,2.8)-t*.6));
  vec2 w=uv+(r)*.42+(M-.5)*.06;
  vec2 c=vec2(.55+.08*sin(T*.23),.80+.05*cos(T*.19));
  float d=length((w-c)/vec2(.44+.05*sin(T*.31),.88));
  float fold=length((w-vec2(c.x-.07+.08*sin(T*.27),c.y-.12))/vec2(.2,.44));
  vec3 bg=mix(vec3(.76,.68,.66),vec3(.64,.55,.55),uv.y);
  vec3 col=bg;
  col=mix(col,vec3(.93,.74,.62),smoothstep(.75,.1,length((uv-vec2(.62,.22))*vec2(1.,1.25)))*.55);
  col=mix(col,vec3(.98,.80,.63),smoothstep(1.25,.8,d));
  col=mix(col,vec3(.95,.47,.22),smoothstep(.95,.48,d)*.95);
  col=mix(col,vec3(.72,.22,.11),smoothstep(1.05,.45,fold)*.85);
  col=mix(col,vec3(.46,.11,.07),smoothstep(.6,.12,fold)*.7);
  col=mix(col,vec3(1.,.45,.17),smoothstep(.62,0.,length((uv-vec2(1.02,1.))*vec2(1.1,1.4)))*.85);
  col=mix(col,vec3(.6,.52,.52),smoothstep(.55,0.,length((uv-vec2(-.05,1.05))*vec2(1.2,1.3)))*.5);
  return col;}
void main(){
  vec2 uv=gl_FragCoord.xy/R;uv.y=1.-uv.y;
  float asp=R.x/R.y;vec2 P=vec2(uv.x*asp,uv.y);
  vec3 col=scene(uv);
  for(int i=0;i<2;i++){
    float fi=float(i);
    vec2 cen=vec2(asp*(.36+.34*fi+.16*sin(T*(.10+.04*fi)+fi*2.4)),.26+.3*fi+.08*cos(T*(.08+.03*fi)+fi*1.3));
    float rad=(.15-.04*fi)*(1.+.03*sin(T*.5+fi));
    vec2 v=(P-cen)/rad;float dd=dot(v,v);float aa=2.5/(rad*R.y);
    col*=1.-.05*smoothstep(1.7,1.05,length((P-cen-vec2(.025,.04))/rad))*smoothstep(1.,1.+aa,dd);
    if(dd<1.+aa){
      float z=sqrt(max(0.,1.-dd));
      vec2 off=vec2(v.x/asp,v.y)*rad;
      vec2 rf=uv-off*(.9-.6*z);
      vec3 g=scene(rf);
      g=mix(g,vec3(1.,.97,.95),.10);
      g*=1.-.14*smoothstep(.1,1.,v.y)*(1.-z);
      float fres=pow(1.-z,3.);
      g=mix(g,vec3(1.,.98,.96),fres*.08);
      vec2 hl=v-vec2(-.36,-.44);g+=vec3(1.)*.5*exp(-dot(hl,hl)*22.);
      vec2 hl2=v-vec2(.3,.55);g+=vec3(1.,.9,.8)*.22*exp(-dot(hl2,hl2)*14.);
      float edge=1.-smoothstep(.55,1.,dd);
      col=mix(col,g,edge*.4);
    }}
  float gr=fract(sin(dot(gl_FragCoord.xy+fract(T)*97.,vec2(12.9898,78.233)))*43758.5453);
  col+=(gr-.5)*.04;
  gl_FragColor=vec4(col,1.);}`;

const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

/** Draws the flowing gradient on the canvas. Returns false when WebGL isn't available (the CSS blobs show instead). */
function useFlow(cardRef, canvasRef) {
  const [gl, setGl] = useState(false);
  useEffect(() => {
    const cv = canvasRef.current, card = cardRef.current;
    const g = cv?.getContext('webgl', { antialias: false, premultipliedAlpha: false });
    if (!g) return undefined;
    const sh = (t, src) => { const o = g.createShader(t); g.shaderSource(o, src); g.compileShader(o); return g.getShaderParameter(o, g.COMPILE_STATUS) ? o : null; };
    const v = sh(g.VERTEX_SHADER, VS), f = sh(g.FRAGMENT_SHADER, FS);
    if (!v || !f) return undefined;
    const pr = g.createProgram(); g.attachShader(pr, v); g.attachShader(pr, f); g.linkProgram(pr);
    if (!g.getProgramParameter(pr, g.LINK_STATUS)) return undefined;
    g.useProgram(pr);
    const b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    const loc = g.getAttribLocation(pr, 'p'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
    const uR = g.getUniformLocation(pr, 'R'), uT = g.getUniformLocation(pr, 'T'), uM = g.getUniformLocation(pr, 'M');
    setGl(true);
    const reduce = reducedMotion(), DPR = Math.min(1.5, window.devicePixelRatio || 1), t0 = performance.now();
    let W = 0, H = 0, mx = 0.5, my = 0.5, tx = 0.5, ty = 0.5, frame = 0, alive = true;
    const size = () => { const r = cv.getBoundingClientRect(); const w = Math.max(1, Math.round(r.width * DPR * 0.85)), h = Math.max(1, Math.round(r.height * DPR * 0.85)); if (w !== W || h !== H) { W = w; H = h; cv.width = w; cv.height = h; g.viewport(0, 0, w, h); } };
    const draw = (now) => {
      if (!alive) return;
      size(); mx += (tx - mx) * 0.04; my += (ty - my) * 0.04;
      g.uniform2f(uR, W, H); g.uniform1f(uT, reduce ? 8 : (now - t0) / 1000 + 8); g.uniform2f(uM, mx, my); g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      if (!reduce && !document.hidden) frame = requestAnimationFrame(draw);
    };
    const move = (e) => { const r = card.getBoundingClientRect(); tx = (e.clientX - r.left) / r.width; ty = (e.clientY - r.top) / r.height; };
    const leave = () => { tx = 0.5; ty = 0.5; };
    const redraw = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
    card.addEventListener('pointermove', move); card.addEventListener('pointerleave', leave);
    window.addEventListener('resize', redraw); document.addEventListener('visibilitychange', redraw);
    frame = requestAnimationFrame(draw);
    return () => {
      alive = false; cancelAnimationFrame(frame);
      card.removeEventListener('pointermove', move); card.removeEventListener('pointerleave', leave);
      window.removeEventListener('resize', redraw); document.removeEventListener('visibilitychange', redraw);
      g.deleteBuffer(b); g.deleteProgram(pr); g.deleteShader(v); g.deleteShader(f);
    };
  }, [cardRef, canvasRef]);
  return gl;
}

export default function AuthVisual() {
  const cardRef = useRef(null), canvasRef = useRef(null);
  const gl = useFlow(cardRef, canvasRef);
  const [i, setI] = useState(0);
  const [tick, setTick] = useState(0); // restarts the auto-advance timer after an arrow click
  useEffect(() => {
    if (reducedMotion()) return undefined;
    const id = setInterval(() => setI((n) => (n + 1) % SLIDES.length), 7000);
    return () => clearInterval(id);
  }, [tick]);
  const go = (d) => { setI((n) => (n + d + SLIDES.length) % SLIDES.length); setTick((t) => t + 1); };
  const s = SLIDES[i];
  return (
    <section className="hz-brand" aria-label="About Hazdemy" aria-roledescription="carousel">
      <div className={`hz-card${gl ? ' gl' : ''}`} ref={cardRef}>
        <canvas ref={canvasRef} className="hz-flow" aria-hidden="true" />
        <div className="hz-mesh" aria-hidden="true"><i className="m1" /><i className="m2" /><i className="m3" /><i className="m4" /><i className="m5" /><span className="hz-grain" /></div>
        <div className="hz-cbody" key={i}>
          <div className="hz-chips">{s.chips.map((c) => <span key={c}>{c}</span>)}</div>
          <div className="hz-quote" aria-live="polite">
            <p>{s.quote}</p>
            <div className="hz-qby"><b>{s.by}</b><span>{s.role}</span></div>
          </div>
        </div>
        <div className="hz-notch">
          <button className="hz-arr" type="button" onClick={() => go(-1)} aria-label="Previous slide"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg></button>
          <button className="hz-arr" type="button" onClick={() => go(1)} aria-label="Next slide"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></button>
        </div>
      </div>
    </section>
  );
}
