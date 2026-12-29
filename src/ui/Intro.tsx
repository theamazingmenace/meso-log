import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, saveSettings } from '../data/db'
import { Icon, Tag, go } from './common'

/** Small still pictures made from the app's own parts, so they always match the real screens. */
/** Shrunk inside a phone outline, so it reads as an example and not as the page itself. */
const PlanPicture = () => (
  <div className="phone"><div className="screen">
    <p className="screentitle">Upper, lower</p>
    <div className="days">{['Mon', 'Tue', 'Thu', 'Fri'].map((d, i) => <span key={d} className={i ? '' : 'on'}>{d}</span>)}</div>
    <ul className="rows">{([['Bench Press', 'chest'], ['Cable Row', 'back'], ['Lateral Raise', 'shoulders'], ['Incline Curl', 'biceps']] as const).map(([n, m]) => <li key={n}><span className="row"><span><Tag muscle={m} /><b>{n}</b></span><small>3 sets</small></span></li>)}</ul>
  </div></div>
)
const LogPicture = () => (
  <>
    <p className="said">“130 for 8, one more set”</p>
    {([['1', '115 × 10', true], ['2', '130 × 8', true], ['3', '130 × 8', false]] as const).map(([n, t, done]) => <div key={n} className={`set ${done ? 'done' : 'todo'}`}><span className="n">{n}</span><b className="num">{t}</b><span className="tick">{done && <Icon name="check" />}</span></div>)}
  </>
)
const AdjustPicture = () => (
  <>
    <div className="ask"><p>How was the pump?</p><div className="choice">{['None', 'Low', 'Good', 'Amazing'].map((x) => <span key={x} className={x === 'Good' ? 'on' : ''}>{x}</span>)}</div></div>
    <div className="weeks">{([['Week 1', '130 × 8'], ['Week 2', '135 × 8']] as const).map(([w, t]) => <div key={w}><small>{w}</small><b className="num">{t}</b></div>)}</div>
  </>
)
const STEPS = [
  { title: 'Plan your meso', text: 'A meso is a few weeks of the same workouts. Start from a template or pick your own days and exercises.', Picture: PlanPicture },
  { title: 'Log each set', text: 'Set the weight and reps, then tap Log set. Or tap the mic and say it.', Picture: LogPicture },
  { title: 'Next week adjusts', text: 'You choose the weights in week 1. After that, the app suggests them from what you lifted and how it felt.', Picture: AdjustPicture },
] as const

export function Intro({ onClose }: { onClose(finished: boolean): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(0)
  const last = step === STEPS.length - 1
  useEffect(() => { const d = dialog.current!; if (!d.open) d.showModal(); d.querySelector<HTMLElement>('.wide')?.focus({ focusVisible: false } as FocusOptions); return () => d.close() }, [])
  const show = (i: number) => track.current!.scrollTo({ left: i * track.current!.clientWidth })
  return (
    <dialog ref={dialog} className="sheet full intro" aria-label="How to use this app" onCancel={(e) => { e.preventDefault(); onClose(false) }}>
      <div className="sheetbody">
        <header><span className="meta">Step {step + 1} of {STEPS.length}</span><button type="button" className="small skip" onClick={() => onClose(false)}>Skip</button></header>
        <div className="track" ref={track} tabIndex={0} role="group" aria-label="Steps" onScroll={(e) => setStep(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
          {STEPS.map(({ title, text, Picture }, i) => <section key={title} aria-hidden={i !== step}><div className="picture" aria-hidden="true"><Picture /></div><h2>{title}</h2><p>{text}</p></section>)}
        </div>
        <footer>{step > 0 && <button type="button" className="quiet" onClick={() => show(step - 1)}>Back</button>}<button type="button" autoFocus className="main wide" onClick={() => (last ? onClose(true) : show(step + 1))}>{last ? 'Get started' : 'Next'}</button></footer>
      </div>
    </dialog>
  )
}

/** Shows the steps once, and only to someone who has nothing in the app yet. */
export function FirstRun() {
  const fresh = useLiveQuery(async () => !(await db.settings.get('settings'))?.introSeen && !(await db.mesos.count()), [])
  return fresh ? <Intro onClose={(finished) => { saveSettings({ introSeen: true }); if (finished) go('mesos') }} /> : null
}
