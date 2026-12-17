// A batch's real class times: "Live now" / "Ended", and when the instructor actually started and ended the class
// (recorded by the classroom). Used on the Schedule page and in a course's Schedule tab.
import Icon from './Icon.jsx';

/** past / now / upcoming, where a batch whose last class the instructor has ended counts as past. */
export const batchPhase = (b, today = new Date().toISOString().slice(0, 10)) => (b.endDate < today || b.endedOn?.[b.endDate] ? 'past' : b.startDate <= today ? 'now' : 'upcoming');

const hm = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const dayName = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
/** What actually happened in the class: live now / ended, and the times the instructor started and ended it (your time). */
export default function ClassState({ b, phase }) {
  const days = [...new Set([...Object.keys(b.startedOn || {}), ...Object.keys(b.endedOn || {})])].sort();
  const last = days[days.length - 1];
  const started = last && b.startedOn?.[last], ended = last && b.endedOn?.[last];
  const liveNow = phase === 'now' && started && !ended && last === new Intl.DateTimeFormat('en-CA', { timeZone: b.timeZone || 'UTC' }).format(new Date()); // today where the batch is
  return (<>
    {liveNow ? <span className="pill ok"><i className="sc-live-dot" />Live now</span>
      : phase === 'now' ? <span className="pill ok">Running now</span>
      : phase === 'past' && b.endedOn?.[b.endDate] ? <span className="pill gone">Ended</span> : null}
    {last && <span className="sc-actual" title="When the instructor actually started and ended the class">
      <Icon name="clock" small />{days.length > 1 ? `${dayName(last)}: ` : ''}{started ? `Started ${hm(started)}` : ''}{started && ended ? ' · ' : ''}{ended ? `Ended ${hm(ended)}` : started ? ' · in progress' : ''}
    </span>}
  </>);
}

