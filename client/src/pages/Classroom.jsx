import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useAuth } from '../lib/auth.jsx';
import { MeetClient, levelMeter } from '../lib/meet.js';
import { clock, dateRange } from '../lib/timezones.js';
import { ClassRecorder, canRecord } from '../lib/recorder.js';
import FeedbackForm from '../components/FeedbackForm.jsx';
import { BackgroundProcessor, backgroundsSupported, brandDesign, ownPicture, savedBackground, saveBackground, savedOwnPicture, saveOwnPicture } from '../lib/background.js';

/* A live class inside ATLAS (/classroom/<courseId>/<batchId>): a lobby to check camera and mic, then the class:
   everyone's video, screen sharing, raised hands, chat, and for instructors mute / remove. */

const VIDEO = { width: { ideal: 1280 }, height: { ideal: 720 }, aspectRatio: { ideal: 16 / 9 }, frameRate: { ideal: 24 } }; // HD, wide
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const sameTracks = (a, b) => (a?.getTracks().map((t) => t.id).join() || '') === (b?.getTracks().map((t) => t.id).join() || '');
/** Pictures only: every video is muted, the sound of each person plays from their own <audio> (see Sound). */
function Video({ stream, mirror }) {
  const ref = useRef(null);
  useEffect(() => { const v = ref.current; if (v && !sameTracks(v.srcObject, stream)) v.srcObject = stream || null; }, [stream]);
  return <video ref={ref} autoPlay playsInline muted className={mirror ? 'mirror' : ''} />;
}
function Sound({ stream }) {
  const ref = useRef(null);
  const audio = stream?.getAudioTracks()[0];
  useEffect(() => { if (ref.current) { ref.current.srcObject = audio ? new MediaStream([audio]) : null; ref.current.play?.().catch(() => {}); } }, [audio]);
  return <audio ref={ref} autoPlay />;
}

/** Why a camera or mic couldn't be opened, in words. */
const deviceProblem = (err) => (err?.name === 'NotAllowedError' ? 'Your browser blocked the camera and microphone. Allow them from the address bar, then try again.'
  : err?.name === 'NotFoundError' ? 'No camera or microphone was found.'
  : err?.name === 'NotReadableError' ? 'Another app is using your camera or microphone.'
  : !navigator.mediaDevices ? 'Video needs a secure (https) connection.' : 'The camera or microphone couldn’t be opened.');

export default function Classroom() {
  const { courseId, batchId } = useParams();
  const { user } = useAuth();
  const base = `/api/meet/${encodeURIComponent(courseId)}/${encodeURIComponent(batchId)}`;
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState('lobby'); // lobby · live · left · removed
  // camera and mic start off: nothing is asked for until you turn one on
  const [mic, setMic] = useState(false);
  const [cam, setCam] = useState(false);
  const [tracks, setTracks] = useState({ audio: null, video: null }); // my camera and mic
  const [screen, setScreen] = useState(null); // my screen share track
  const [devErr, setDevErr] = useState('');
  const [me, setMe] = useState(null);
  const [peers, setPeers] = useState([]);
  const [chat, setChat] = useState([]);
  const [panel, setPanel] = useState(null); // chat · people
  const [unread, setUnread] = useState(0);
  const [notice, setNotice] = useState('');
  const [ended, setEnded] = useState(null); // the instructor ended the class: { by, feedback }
  const [ending, setEnding] = useState(null); // the instructor's "End class" window: { feedback }
  const [link, setLink] = useState('live');
  const [pinned, setPinned] = useState(null);
  const [speaking, setSpeaking] = useState({});
  const [recording, setRecording] = useState(false);
  // the background behind you: chosen here, kept in this browser; the camera goes through it before anyone sees it
  const [bgChoice, setBgChoiceState] = useState(savedBackground);
  const [bgSpec, setBgSpec] = useState(null); // { kind: 'blur', amount } · { kind: 'image', src } · null
  // a picture behind you is shown as others see it (not mirrored), so its words read the right way round
  const flat = bgSpec?.kind === 'image';
  const [camOut, setCamOut] = useState(null); // the camera picture sent and shown (with its background)
  const [bgOpen, setBgOpen] = useState(false);
  const bgProc = useRef(null);
  const setBgChoice = (c) => { setBgChoiceState(c); saveBackground(c); };
  const recorder = useRef(null);
  const recFeed = useRef([]); // the tiles as the recording should draw them (set while rendering the class)
  useEffect(() => { recorder.current?.update(recFeed.current); });
  // closing the tab would lose the recording: the browser asks first
  useEffect(() => {
    if (!recording) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [recording]);
  const client = useRef(null);
  const panelRef = useRef(panel);
  panelRef.current = panel;
  const back = user?.role === 'Learner' ? `/learn/courses/${courseId}` : user?.role === 'Instructor' ? '/teach/schedule' : `/courses/${courseId}`;

  const flash = useCallback((t) => { setNotice(t); clearTimeout(flash.t); flash.t = setTimeout(() => setNotice(''), 4000); }, []);

  useEffect(() => { api.get(base).then(setInfo).catch((e) => setError(e.message)); }, [base]);

  // camera and mic: asked for on the lobby, together, falling back to whichever works
  const openDevices = useCallback(async (want = { audio: true, video: true }) => {
    setDevErr('');
    const got = { audio: null, video: null };
    const ask = async (c) => { try { return await navigator.mediaDevices.getUserMedia(c); } catch (e) { return e; } };
    if (!navigator.mediaDevices?.getUserMedia) { setDevErr(deviceProblem()); return got; }
    let r = await ask({ audio: want.audio, video: want.video && VIDEO });
    if (r instanceof Error && want.audio && want.video) {
      const a = await ask({ audio: true }), v = await ask({ video: VIDEO });
      if (!(a instanceof Error)) got.audio = a.getAudioTracks()[0];
      if (!(v instanceof Error)) got.video = v.getVideoTracks()[0];
      if (!got.audio && !got.video) setDevErr(deviceProblem(r));
      else setDevErr(!got.audio ? 'No microphone: others won’t hear you.' : 'No camera: others will see your initials.');
      return got;
    }
    if (r instanceof Error) { setDevErr(deviceProblem(r)); return got; }
    got.audio = r.getAudioTracks()[0] || null; got.video = r.getVideoTracks()[0] || null;
    return got;
  }, []);

  // everything stops when the page closes
  const tracksRef = useRef(tracks); tracksRef.current = tracks;
  const screenRef = useRef(screen); screenRef.current = screen;
  useEffect(() => () => { client.current?.leave(); Object.values(tracksRef.current).forEach((t) => t?.stop()); screenRef.current?.stop(); }, []);
  useEffect(() => { const bye = () => client.current?.leave(); window.addEventListener('pagehide', bye); return () => window.removeEventListener('pagehide', bye); }, []);

  useEffect(() => { if (tracks.audio) tracks.audio.enabled = mic; }, [mic, tracks.audio]);

  // the choice → what to draw (the Hazdemy designs are drawn with your name, once)
  const designs = useRef({});
  useEffect(() => {
    let live = true;
    const id = bgChoice.id, name = info?.you.name || user?.name || '';
    const set = (v) => { if (live) setBgSpec(v); };
    if (id === 'none') set(null);
    else if (id === 'blur-light') set({ kind: 'blur', amount: 8 });
    else if (id === 'blur-strong') set({ kind: 'blur', amount: 18 });
    else if (id === 'hz-light' || id === 'hz-dark') {
      const theme = id === 'hz-dark' ? 'dark' : 'light';
      (designs.current[theme] ||= brandDesign(theme, name)).then((src) => set({ kind: 'image', src }), () => set({ kind: 'blur', amount: 12 }));
    } else if (id === 'own') { const src = savedOwnPicture(); set(src ? { kind: 'image', src } : null); }
    else set(bgChoice.src ? { kind: 'image', src: bgChoice.src } : null);
    return () => { live = false; };
  }, [bgChoice, info?.you.name]); // eslint-disable-line react-hooks/exhaustive-deps
  // the camera through the background processor (or straight through with no background)
  useEffect(() => {
    const raw = tracks.video;
    if (!raw || !bgSpec || !backgroundsSupported()) { bgProc.current?.stop(); bgProc.current = null; setCamOut(raw || null); return; }
    if (bgProc.current && bgProc.current.input === raw) { bgProc.current.setBackground(bgSpec); return; }
    bgProc.current?.stop();
    bgProc.current = new BackgroundProcessor(raw, bgSpec);
    setCamOut(bgProc.current.track);
  }, [tracks.video, bgSpec]);
  useEffect(() => () => bgProc.current?.stop(), []);
  // in the class: everyone gets the new picture when it changes (unless you're presenting your screen)
  useEffect(() => { if (phase === 'live' && !screen) client.current?.setTrack('video', cam ? camOut : null); }, [camOut]); // eslint-disable-line react-hooks/exhaustive-deps

  const join = () => {
    if (!info) return;
    const c = new MeetClient({
      base, ice: info.iceServers, local: { audio: tracks.audio, video: cam ? camOut : null },
      on: (ev, data) => {
        if (ev === 'peers') setPeers([...c.peers.values()].map((p) => ({ ...p })));
        else if (ev === 'self') setMe(data);
        else if (ev === 'chat-all') setChat([...data]);
        else if (ev === 'chat' || ev === 'system') {
          setChat((l) => [...l, ev === 'system' ? { id: 'sys' + Math.random(), system: true, text: data.text, at: new Date().toISOString() } : data]);
          if (ev === 'chat' && data.from !== c.id && panelRef.current !== 'chat') setUnread((n) => n + 1);
        } else if (ev === 'connection') setLink(data);
        else if (ev === 'mute') { setMic(false); c.state({ mic: false }); flash(`${data.by} muted you. Turn your mic back on when you want to talk.`); }
        else if (ev === 'feedback') { // the instructor asked for the feedback form now
          if (fbDoneRef.current === true) flash(`${data.by} asked for feedback. You've already answered, thank you!`);
          else { setAskFb('push'); flash(`${data.by} asked everyone to fill in the training feedback.`); }
        }
        else if (ev === 'removed') { setPhase('removed'); setNotice(`${data.by} removed you from the class.`); }
        else if (ev === 'ended') { setEnded(data); setPhase('ended'); }
      }
    });
    if (!cam && tracks.video) { tracks.video.stop(); setTracks((t) => ({ ...t, video: null })); }
    client.current = c;
    c.start({ mic: mic && !!tracks.audio, cam: cam && !!tracks.video });
    setPhase('live');
  };

  // the instructor ends the class for everyone, and can ask each learner for the feedback form
  const endClass = async () => {
    const ask = !!ending?.feedback;
    setEnding(null);
    if (recorder.current) await stopRec();
    try { await client.current?.host('end', '', { feedback: ask }); } catch (x) { flash(x.message); return; }
    client.current?.leave(); client.current = null;
    Object.values(tracks).forEach((t) => t?.stop()); screen?.stop();
    setTracks({ audio: null, video: null }); setScreen(null); setPeers([]);
    setEnded({ by: 'you', feedback: ask, host: true }); setPhase('ended');
  };
  // a learner leaving answers the training feedback first; the call stays on until they've sent it
  const [askFb, setAskFb] = useState(false);
  const [fbDone, setFbDone] = useState(null); // null: not checked yet
  const fbDoneRef = useRef(null); fbDoneRef.current = fbDone;
  const learnerHere = phase === 'live' && info && !info.you.host;
  useEffect(() => {
    if (!learnerHere || fbDone !== null) return;
    api.get(`/api/learn/feedback/${courseId}`).then((f) => setFbDone(!!f.at), () => setFbDone(true)); // can't load it: don't trap them
  }, [learnerHere, fbDone, courseId]);
  // closing the tab before answering: the browser asks first
  useEffect(() => {
    if (!learnerHere || fbDone !== false) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [learnerHere, fbDone]);
  const tryLeave = () => (learnerHere && fbDone === false ? setAskFb('leave') : leave());
  // instructor: put the feedback form on every learner's screen
  const pushFeedback = async () => {
    try { const r = await client.current?.host('feedback', ''); flash(r?.sent ? `Feedback form sent to ${r.sent} learner${r.sent === 1 ? '' : 's'}.` : 'No learners are in the class yet.'); }
    catch (x) { flash(x.message); }
  };
  const leave = async () => {
    setAskFb(false);
    if (recorder.current) await stopRec();
    client.current?.leave(); client.current = null;
    Object.values(tracks).forEach((t) => t?.stop()); screen?.stop();
    setTracks({ audio: null, video: null }); setScreen(null); setPeers([]);
    setPhase('left');
  };
  // removed by the instructor: stop the camera too
  useEffect(() => { if (phase === 'removed' || phase === 'ended') { Object.values(tracksRef.current).forEach((t) => t?.stop()); screenRef.current?.stop(); } }, [phase]);

  const toggleMic = async () => {
    let a = tracks.audio;
    if (!a) {
      const t = await openDevices({ audio: true, video: false });
      if (!t.audio) return;
      a = t.audio; setTracks((x) => ({ ...x, audio: a }));
      await client.current?.setTrack('audio', a);
    }
    const on = !mic; setMic(on); client.current?.state({ mic: on });
  };
  // camera off really stops it (the light goes out); on asks for it again
  const toggleCam = async () => {
    if (cam) {
      tracks.video?.stop(); setTracks((x) => ({ ...x, video: null })); setCam(false);
      if (!screen) await client.current?.setTrack('video', null);
      client.current?.state({ cam: false });
      return;
    }
    const t = await openDevices({ audio: false, video: true });
    if (!t.video) return;
    setTracks((x) => ({ ...x, video: t.video })); setCam(true); // its picture (with the background) is sent when ready
    client.current?.state({ cam: true });
  };
  const toggleScreen = async () => {
    if (screen) { screen.stop(); return stopScreen(); }
    let s;
    try { s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15 } }, audio: false }); }
    catch (e) { if (e?.name !== 'NotAllowedError') flash('Screen sharing isn’t available in this browser.'); return; }
    const t = s.getVideoTracks()[0];
    t.contentHint = 'detail';
    t.onended = () => stopScreen();
    setScreen(t);
    await client.current?.setTrack('video', t);
    client.current?.state({ screen: true });
  };
  const camRef = useRef(null); camRef.current = cam ? camOut : null;
  const stopScreen = async () => {
    setScreen(null);
    await client.current?.setTrack('video', camRef.current);
    client.current?.state({ screen: false });
  };
  const toggleHand = () => client.current?.state({ hand: !me?.hand });

  // recording (instructors): made in this browser and downloaded when it stops; everyone sees that it's on
  const startRec = () => {
    if (!canRecord()) return flash('This browser can’t record. Use Chrome, Edge or Firefox on a computer.');
    try {
      const r = new ClassRecorder();
      r.update(recFeed.current);
      r.start();
      recorder.current = r;
      setRecording(true);
      client.current?.state({ rec: true });
      flash('Recording started. Everyone in the class can see that it’s on.');
    } catch (e) { flash('The recording couldn’t start: ' + (e.message || e)); }
  };
  const stopRec = async () => {
    const r = recorder.current;
    if (!r) return;
    recorder.current = null;
    setRecording(false);
    client.current?.state({ rec: false });
    const { blob, ext } = await r.stop();
    if (!blob.size) return flash('Nothing was recorded.');
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '-');
    const name = `${[info?.course.code, info?.course.name].filter(Boolean).join(' ')} ${stamp}`.replace(/[\\/:*?"<>|]+/g, '').trim();
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${name}.${ext}` });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    flash(`Recording saved to your Downloads folder (${Math.max(1, Math.round(blob.size / 1048576))} MB).`);
  };
  // leaving the page another way (Back, a link): the recording is still saved
  const stopRecRef = useRef(stopRec); stopRecRef.current = stopRec;
  useEffect(() => () => { if (recorder.current) stopRecRef.current(); }, []);

  const openPanel = (p) => { setPanel((x) => (x === p ? null : p)); if (p === 'chat') setUnread(0); };

  // who is talking: a ring round their tile
  const myStream = useMemo(() => {
    const ts = [screen || (cam ? camOut : null), tracks.audio].filter(Boolean);
    return ts.length ? new MediaStream(ts) : null;
  }, [screen, cam, camOut, tracks.audio]);
  const meterKey = peers.map((p) => p.id + ':' + p.stream?.getAudioTracks()[0]?.id).join('|') + '|me:' + tracks.audio?.id;
  useEffect(() => {
    if (phase !== 'live') return;
    const meters = [['me', tracks.audio ? new MediaStream([tracks.audio]) : null], ...peers.map((p) => [p.id, p.stream])].map(([id, s]) => [id, levelMeter(s)]).filter(([, m]) => m);
    const t = setInterval(() => {
      const next = {};
      for (const [id, m] of meters) if (m.read() > 0.06) next[id] = true;
      setSpeaking((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    }, 250);
    return () => { clearInterval(t); meters.forEach(([, m]) => m.stop()); };
  }, [phase, meterKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return (
    <div className="cr-shell"><div className="cr-card cr-msg"><Icon name="alert" /><h1>Can’t open this class</h1><p>{error}</p><Link className="btn" to={back}>Go back</Link></div></div>
  );
  if (!info) return <div className="cr-shell"><div className="boot" aria-busy="true" /></div>;

  const title = <>{info.course.code && <span className="cr-code">{info.course.code}</span>}{info.course.name}</>;
  const b = info.batch, when = b ? [b.startDate && b.endDate ? dateRange(b) : '', b.startTime && b.endTime ? `${clock(b.startTime)} – ${clock(b.endTime)}` : ''].filter(Boolean).join(' · ') || 'Batch class' : 'Course class';

  if (phase === 'ended') return (
    <div className="cr-shell"><div className={`cr-card cr-msg${ended?.feedback ? ' cr-fb' : ''}`}>
      <Icon name="check" />
      <h1>{ended?.host ? 'You ended the class' : 'The class has ended'}</h1>
      <p>{ended?.host ? (ended.feedback ? 'Everyone in the class was asked for their feedback.' : 'Everyone has left the class.') : <>{title}{ended?.by ? <> · ended by {ended.by}</> : null}</>}</p>
      {ended?.feedback && !info.you.host && <div className="cr-fbform"><h2>Your feedback</h2><FeedbackForm courseId={courseId} /></div>}
      <div className="cr-row"><Link className="btn primary" to={back}>Done</Link></div>
    </div></div>
  );

  if (phase === 'left' || phase === 'removed') return (
    <div className="cr-shell"><div className="cr-card cr-msg">
      <Icon name={phase === 'removed' ? 'alert' : 'check'} />
      <h1>{phase === 'removed' ? 'You were removed from the class' : 'You left the class'}</h1>
      <p>{phase === 'removed' ? notice : title}</p>
      <div className="cr-row">{phase === 'left' && <button className="btn" onClick={() => { setPhase('lobby'); Object.values(tracks).forEach((t) => t?.stop()); setTracks({ audio: null, video: null }); setCam(false); setMic(false); }}>Rejoin</button>}<Link className="btn primary" to={back}>Done</Link></div>
    </div></div>
  );

  if (phase === 'lobby') {
    const preview = cam && camOut ? new MediaStream([camOut]) : null;
    const full = info.inRoom.length >= info.max;
    return (
      <div className="cr-shell">
        <div className="cr-lobby">
          <div className="cr-preview">
            {preview ? <Video stream={preview} mirror={!flat} /> : <div className="cr-avatar big">{initials(info.you.name)}</div>}
            <div className="cr-pv-bar">
              <button className={`cr-btn${mic ? '' : ' off'}`} onClick={() => (tracks.audio ? setMic((m) => !m) : toggleMic())} aria-pressed={!mic} title={mic ? 'Turn off microphone' : 'Turn on microphone'}><Icon name={mic ? 'mic' : 'micoff'} /></button>
              <button className={`cr-btn${cam ? '' : ' off'}`} onClick={async () => { if (cam) { tracks.video?.stop(); setTracks((x) => ({ ...x, video: null })); setCam(false); } else { const t = await openDevices({ audio: false, video: true }); if (t.video) { setTracks((x) => ({ ...x, video: t.video })); setCam(true); } } }} aria-pressed={!cam} title={cam ? 'Turn off camera' : 'Turn on camera'}><Icon name={cam ? 'video' : 'videooff'} /></button>
              <button className={`cr-btn${bgChoice.id !== 'none' ? ' on' : ''}`} onClick={() => setBgOpen((v) => !v)} title="Background" aria-expanded={bgOpen} disabled={!cam}><Icon name="bgfx" /></button>
            </div>
            {bgOpen && <BackgroundPicker choice={bgChoice} onChoose={setBgChoice} name={info.you.name} onClose={() => setBgOpen(false)} />}
            <span className="cr-pv-name">{info.you.name}{info.you.host && ' · Instructor'}</span>
          </div>
          <div className="cr-join">
            <span className="cr-live"><i />Live class</span>
            <h1>{title}</h1>
            <p className="cr-when"><Icon name="cal" small />{when}</p>
            <p className="cr-who">{info.inRoom.length
              ? <><b>{info.inRoom.length}</b> in the class now: {info.inRoom.slice(0, 4).map((p) => p.name + (p.host ? ' (instructor)' : '')).join(', ')}{info.inRoom.length > 4 ? ` and ${info.inRoom.length - 4} more` : ''}</>
              : info.you.host ? 'No one is here yet. Start the class and your learners can join.' : 'No one is here yet. You can wait in the class for your instructor.'}</p>
            {info.inRoom.some((p) => p.rec) && <p className="cr-warn rec" role="status"><Icon name="rec" small />This class is being recorded by the instructor.</p>}
            {devErr && <p className="cr-warn" role="alert"><Icon name="warn" small />{devErr}</p>}
            <div className="cr-row">
              <button className="btn primary" onClick={join} disabled={full}><Icon name="video" small />{full ? 'Class is full' : info.you.host && !info.inRoom.length ? 'Start class' : 'Join class'}</button>
              <Link className="btn" to={back}>Back</Link>
            </div>
            <p className="note">Video goes straight between the people in the class; Hazdemy doesn’t record it.</p>
          </div>
        </div>
      </div>
    );
  }

  // ---------- in the class ----------
  const tiles = [
    { id: 'me', self: true, name: me?.name || info.you.name, host: info.you.host, mic, cam: cam && !!camOut, screen: !!screen, hand: !!me?.hand, stream: myStream },
    ...peers
  ];
  const sharer = tiles.find((t) => t.screen && !t.self);
  const focus = (pinned && tiles.find((t) => t.id === pinned)) || sharer || null;
  const rest = focus ? tiles.filter((t) => t !== focus) : tiles;
  const hands = tiles.filter((t) => t.hand);
  const cols = Math.ceil(Math.sqrt(rest.length));

  const shows = (t) => !!(t.stream && (t.self ? t.cam || t.screen : (t.cam || t.screen) && t.stream.getVideoTracks().length));
  recFeed.current = tiles.map((t) => ({ id: t.id, name: t.name, host: t.host, mic: t.mic, screen: t.screen, stream: t.stream, showVideo: shows(t) }));
  const recOn = recording || peers.some((p) => p.rec);
  const tile = (t, big) => {
    const showVideo = shows(t);
    return (
      <div key={t.id} className={`cr-tile${big ? ' big' : ''}${speaking[t.id] && t.mic ? ' talking' : ''}${t.screen ? ' sharing' : ''}`} onDoubleClick={() => setPinned((x) => (x === t.id ? null : t.id))}>
        {showVideo ? <Video stream={t.stream} mirror={t.self && !t.screen && !flat} /> : <div className="cr-avatar">{initials(t.name)}</div>}
        <span className="cr-name">{!t.mic && <Icon name="micoff" small />}{t.name}{t.self ? ' (you)' : ''}{t.host && <em>Instructor</em>}{t.screen && <em>Presenting</em>}</span>
        {t.hand && <span className="cr-hand" title="Hand raised"><Icon name="hand" small /></span>}
        {!t.self && t.link && !['connected', 'new'].includes(t.link) && (t.stream?.getTracks().length || t.link === 'failed') ? <span className="cr-link">{t.link === 'failed' ? 'Can’t connect' : t.link === 'connecting' ? 'Connecting…' : t.link}</span> : null}
        <button className="cr-pin" onClick={() => setPinned((x) => (x === t.id ? null : t.id))} title={pinned === t.id ? 'Unpin' : 'Pin to the big screen'}><Icon name="pin" small /></button>
      </div>
    );
  };

  return (
    <div className={`cr-room${recOn ? ' is-rec' : ''}`}>
      <header className="cr-top">
        <div className="cr-ttl"><span className="cr-live"><i />Live</span><b>{title}</b><span className="note">{when}</span></div>
        <div className="cr-row">
          {link !== 'live' && <span className="pill warn">Reconnecting…</span>}
          {recOn && <span className="pill cr-rec" title={recording ? 'You are recording this class' : 'The instructor is recording this class'}><i />Recording</span>}
          {hands.length > 0 && <span className="pill cr-hands"><Icon name="hand" small />{hands.length} hand{hands.length > 1 ? 's' : ''} up</span>}
          <span className="pill"><Icon name="people" small />{tiles.length}</span>
        </div>
      </header>
      {notice && <div className="cr-notice" role="status">{notice}</div>}
      <div className={`cr-main${panel ? ' with-panel' : ''}`}>
        <div className={`cr-stage${focus ? ' focus' : ''}`}>
          {focus && <div className="cr-spot">{tile(focus, true)}</div>}
          <div className={focus ? 'cr-strip' : 'cr-grid'} style={focus ? undefined : { '--cols': cols, '--rows': Math.ceil(rest.length / cols) }}>{rest.map((t) => tile(t))}</div>
        </div>
        {panel && (
          <aside className="cr-panel">
            <div className="cr-ptabs">
              <button className={panel === 'chat' ? 'on' : ''} onClick={() => openPanel('chat')}>Chat</button>
              <button className={panel === 'people' ? 'on' : ''} onClick={() => setPanel('people')}>People ({tiles.length})</button>
              <button className="x" onClick={() => setPanel(null)} aria-label="Close"><Icon name="x" small /></button>
            </div>
            {panel === 'chat' ? <Chat chat={chat} myId={client.current?.id} onSend={(t) => client.current?.say(t)} />
              : <People tiles={tiles} host={info.you.host} act={(a, id) => client.current?.host(a, id).catch((e) => flash(e.message))} />}
          </aside>
        )}
      </div>
      <footer className="cr-bar">
        <div className="cr-bar-l note">{info.you.host ? 'You’re the instructor' : info.you.name}</div>
        <div className="cr-bar-c">
          <button className={`cr-btn${mic ? '' : ' off'}`} onClick={toggleMic} title={mic ? 'Mute' : 'Unmute'} aria-pressed={!mic}><Icon name={mic ? 'mic' : 'micoff'} /></button>
          <button className={`cr-btn${cam ? '' : ' off'}`} onClick={toggleCam} title={cam ? 'Turn off camera' : 'Turn on camera'} aria-pressed={!cam}><Icon name={cam ? 'video' : 'videooff'} /></button>
          <span className="cr-bgwrap"><button className={`cr-btn${bgChoice.id !== 'none' ? ' on' : ''}`} onClick={() => setBgOpen((v) => !v)} title={cam ? 'Background' : 'Turn on your camera to choose a background'} aria-expanded={bgOpen} disabled={!cam}><Icon name="bgfx" /></button>
            {bgOpen && <BackgroundPicker choice={bgChoice} onChoose={setBgChoice} name={info.you.name} onClose={() => setBgOpen(false)} up />}</span>
          {navigator.mediaDevices?.getDisplayMedia && <button className={`cr-btn${screen ? ' on' : ''}`} onClick={toggleScreen} title={screen ? 'Stop presenting' : 'Present your screen'} aria-pressed={!!screen}><Icon name="screen" /></button>}
          <button className={`cr-btn${me?.hand ? ' on' : ''}`} onClick={toggleHand} title={me?.hand ? 'Lower hand' : 'Raise hand'} aria-pressed={!!me?.hand}><Icon name="hand" /></button>
          {info.you.host && <button className={`cr-btn${recording ? ' recording' : ''}`} onClick={recording ? stopRec : startRec} title={recording ? 'Stop recording and save the file' : 'Record this class to your computer'} aria-pressed={recording}><Icon name="rec" /><span>{recording ? 'Stop' : 'Record'}</span></button>}
          <button className="cr-btn leave" onClick={tryLeave} title="Leave the class"><Icon name="hangup" /><span>Leave</span></button>
          {info.you.host && <button className="cr-btn" onClick={pushFeedback} title="Put the training feedback form on every learner's screen"><Icon name="msg" /><span>Feedback form</span></button>}
          {info.you.host && <button className="cr-btn leave end" onClick={() => setEnding({ feedback: !!b && b.endDate <= new Date().toISOString().slice(0, 10) })} title="End the class for everyone"><Icon name="x" /><span>End class</span></button>}
        </div>
        <div className="cr-bar-r">
          <button className={`cr-btn sq${panel === 'people' ? ' on' : ''}`} onClick={() => openPanel('people')} title="People"><Icon name="people" /></button>
          <button className={`cr-btn sq${panel === 'chat' ? ' on' : ''}`} onClick={() => openPanel('chat')} title="Chat"><Icon name="msg" />{unread > 0 && <i className="cr-badge">{unread}</i>}</button>
        </div>
      </footer>
      {ending && (
        <div className="cr-modal" role="dialog" aria-modal="true" aria-labelledby="cr-end-t">
          <div className="cr-modal-box">
            <h2 id="cr-end-t">End the class for everyone?</h2>
            <p className="note">Everyone leaves the class{recording ? ' and your recording is saved' : ''}.</p>
            <label className="cr-check"><input type="checkbox" checked={ending.feedback} onChange={(e) => setEnding({ feedback: e.target.checked })} /><span><b>Ask everyone for feedback</b><span className="note">Learners get the end-of-training feedback form on their screen. Answering it unlocks their certificate.</span></span></label>
            <div className="cr-row"><button className="btn" onClick={() => setEnding(null)}>Cancel</button><button className="btn primary danger" onClick={endClass}>End class</button></div>
          </div>
        </div>
      )}
      {askFb && (
        <div className="cr-modal" role="dialog" aria-modal="true" aria-labelledby="cr-fb-t">
          <div className="cr-modal-box cr-fbleave">
            <h2 id="cr-fb-t">{askFb === 'leave' ? 'Before you leave: your feedback' : 'Training feedback'}</h2>
            <p className="note">{askFb === 'leave' ? 'Please answer the training feedback to leave the class. You stay connected until you send it.' : 'Your instructor asked for your feedback. The class carries on while you answer.'} It also unlocks your certificate once the course is complete.</p>
            <div className="cr-fbleave-form"><FeedbackForm courseId={courseId} onDone={() => { setFbDone(true); if (askFb === 'leave') leave(); else { setAskFb(false); flash('Thank you for your feedback!'); } }} /></div>
            <div className="cr-row"><button className="btn" onClick={() => setAskFb(false)}>{askFb === 'leave' ? 'Back to the class' : 'Answer later'}</button></div>
          </div>
        </div>
      )}
      <div hidden>{peers.map((p) => <Sound key={p.id} stream={p.stream} />)}</div>
    </div>
  );
}

function Chat({ chat, myId, onSend }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [chat.length]);
  const send = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try { await onSend(text); setText(''); } finally { setBusy(false); }
  };
  return (
    <div className="cr-chat">
      <ul>{chat.length ? chat.map((m) => m.system ? <li key={m.id} className="sys">{m.text}</li> : (
        <li key={m.id} className={m.from === myId ? 'mine' : ''}><span className="who">{m.from === myId ? 'You' : m.name}{m.host && <em>Instructor</em>}<time>{time(m.at)}</time></span><p>{m.text}</p></li>
      )) : <li className="sys">Messages are seen by everyone in the class and disappear when it ends.</li>}<li ref={end} aria-hidden="true" /></ul>
      <form onSubmit={send}><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message everyone" maxLength={2000} aria-label="Message" /><button className="btn primary sm" disabled={!text.trim() || busy}><Icon name="send" small /></button></form>
    </div>
  );
}

function People({ tiles, host, act }) {
  return (
    <div className="cr-people">
      {host && tiles.length > 1 && <button className="btn sm" onClick={() => act('mute-all')}><Icon name="micoff" small />Mute everyone</button>}
      <ul>{[...tiles].sort((a, b) => Number(b.hand) - Number(a.hand) || Number(b.host) - Number(a.host)).map((t) => (
        <li key={t.id}>
          <span className="cr-avatar sm">{initials(t.name)}</span>
          <span className="tx"><b>{t.name}{t.self ? ' (you)' : ''}</b>{t.host && <span>Instructor</span>}</span>
          {t.hand && <Icon name="hand" small />}
          <Icon name={t.mic ? 'mic' : 'micoff'} small />
          {host && !t.self && <span className="cr-acts">
            {t.hand && <button onClick={() => act('lower', t.id)} title="Lower hand">Lower</button>}
            {t.mic && <button onClick={() => act('mute', t.id)} title="Mute">Mute</button>}
            {!t.host && <button className="del" onClick={() => act('remove', t.id)} title="Remove from the class">Remove</button>}
          </span>}
        </li>
      ))}</ul>
    </div>
  );
}

/** The background behind you: none, blur, the Hazdemy designs, the brand backgrounds, or your own picture. */
function BackgroundPicker({ choice, onChoose, name, onClose, up }) {
  const [brand, setBrand] = useState([]);
  const [thumbs, setThumbs] = useState({});
  const [own, setOwn] = useState(savedOwnPicture);
  const [err, setErr] = useState('');
  const box = useRef(null), file = useRef(null);
  useEffect(() => { api.get('/api/meet/backgrounds').then(setBrand, () => {}); }, []);
  useEffect(() => { // the Hazdemy designs, small, with your name
    let live = true;
    Promise.all(['light', 'dark'].map((t) => brandDesign(t, name))).then(([l, d]) => { if (live) setThumbs({ 'hz-light': l, 'hz-dark': d }); }).catch(() => {});
    return () => { live = false; };
  }, [name]);
  useEffect(() => {
    const off = (e) => { if (box.current && !box.current.contains(e.target)) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [onClose]);
  const upload = async (f) => {
    setErr('');
    if (!f) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) return setErr('Choose a PNG, JPG or WebP picture.');
    try {
      const src = await ownPicture(f);
      if (!saveOwnPicture(src)) return setErr('That picture is too big to keep. Try a smaller one.');
      setOwn(src); onChoose({ id: 'own', t: Date.now() });
    } catch { setErr('That picture couldn’t be opened.'); }
  };
  const tile = (id, label, look, extra = {}) => (
    <button key={id} type="button" className={`cr-bgt${choice.id === id ? ' on' : ''}`} onClick={() => onChoose({ id, ...extra })} title={label} aria-pressed={choice.id === id}>
      <span className="look">{look}</span><span className="lb">{label}</span>
    </button>
  );
  return (
    <div className={`cr-bgp${up ? ' up' : ''}`} ref={box} role="dialog" aria-label="Background">
      <div className="cr-bgh"><b>Background</b><button type="button" className="x" onClick={onClose} aria-label="Close"><Icon name="x" small /></button></div>
      <div className="cr-bgg">
        {tile('none', 'None', <Icon name="x" />)}
        {tile('blur-light', 'Slight blur', <span className="blur b1" />)}
        {tile('blur-strong', 'Blur', <span className="blur b2" />)}
        {tile('hz-light', 'Hazdemy light', thumbs['hz-light'] ? <img src={thumbs['hz-light']} alt="" /> : <span className="ld" />)}
        {tile('hz-dark', 'Hazdemy dark', thumbs['hz-dark'] ? <img src={thumbs['hz-dark']} alt="" /> : <span className="ld" />)}
        {brand.map((a) => tile(a.id, a.title, <img src={a.url} alt="" loading="lazy" />, { src: a.url }))}
        {own && tile('own', 'My picture', <img src={own} alt="" />)}
        <button type="button" className="cr-bgt add" onClick={() => file.current?.click()} title="Use a picture from this computer"><span className="look"><Icon name="plus" /></span><span className="lb">{own ? 'Change picture' : 'Your picture'}</span></button>
      </div>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
      {err && <p className="cr-warn" role="alert"><Icon name="warn" small />{err}</p>}
      <p className="note">Only your picture changes; the background is made on this computer. Brand backgrounds come from Brand Assets.</p>
    </div>
  );
}

