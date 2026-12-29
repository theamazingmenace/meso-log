import { useEffect, useState } from 'react'
import { Choice, IconButton, Sheet } from './common'

type Answer = 0 | 1 | 2 | 3
export type Topic = 'soreness' | 'joints' | 'pump' | 'workload'

const OPTIONS: Record<Topic, [string, string, string, string]> = {
  soreness: ['Never', 'Healed early', 'Just in time', 'Still sore'],
  joints: ['None', 'A little', 'Moderate', 'A lot'],
  pump: ['None', 'Low', 'Good', 'Amazing'],
  workload: ['Too easy', 'Right', 'At my limit', 'Too much'],
}
const HELP: Record<Topic, { title: string; what: string; pick: string; use: string }> = {
  soreness: { title: 'Soreness', what: 'The ache in a muscle a day or two after training it. This asks how the muscle recovered since you last trained it.',
    pick: '"Just in time" means it stopped hurting right around now. "Healed early" means it felt fine days ago.', use: 'Still sore means one set less next week. Healed early leaves room to add one.' },
  joints: { title: 'Joint pain', what: 'Pain in a joint or tendon, like an elbow, shoulder or knee. It often feels sharp or pinching. Tired, burning muscles don\'t count.',
    pick: 'Answer for this exercise only.', use: 'Moderate holds your sets where they are. A lot takes one away, and swapping the exercise is worth a thought.' },
  pump: { title: 'Pump', what: 'The tight, full, swollen feeling in a muscle right after your sets, from blood filling it.',
    pick: '"Amazing" means it felt so full that it was hard to move. "None" means the muscle feels the same as before.', use: 'A low pump in a muscle that recovers well can add a set next week.' },
  workload: { title: 'Amount of work', what: 'How all the sets for this muscle felt together today, not how heavy one set was.',
    pick: '"At my limit" means you could not have done another good set. "Too much" means your last sets fell apart.', use: 'Too easy can add a set next week. At my limit holds. Too much takes one away.' },
}

/** Every answer given for one exercise, to change after the questions have slid away. */
export function AnswerSheet({ title, answers, onChange, onClose }: { title: string; answers: Partial<Record<Topic, Answer>>; onChange(topic: Topic, v: Answer): void; onClose(): void }) {
  const given = (Object.keys(HELP) as Topic[]).filter((t) => answers[t] !== undefined)
  return (
    <Sheet title="Your answers" onClose={onClose} footer={<button type="button" className="main wide" onClick={onClose}>Done</button>}>
      <p className="hint">{title}</p>
      {given.map((t) => <div key={t} className="answer"><h3>{HELP[t].title}</h3><Choice label={HELP[t].title} options={OPTIONS[t].map((o, i) => [i as Answer, o] as const)} value={answers[t]} onChange={(v) => onChange(t, v)} /></div>)}
      <p className="hint">Joint pain is for this exercise. The rest count for every exercise of the same muscle today.</p>
    </Sheet>
  )
}

/** One feedback question. Once answered it shows the pick for a moment, then slides away so the rows below don't jump. */
export function Ask({ topic, q, value, onPick }: { topic: Topic; q: string; value: Answer | undefined; onPick(v: Answer): void }) {
  const [gone, setGone] = useState(value !== undefined)
  const [help, setHelp] = useState(false)
  const answered = value !== undefined
  useEffect(() => {
    if (!answered) { setGone(false); return }
    const t = setTimeout(() => setGone(true), 750)
    return () => clearTimeout(t)
  }, [answered])
  if (gone && answered) return null
  const h = HELP[topic]
  return (
    <div className={answered ? 'ask leaving' : 'ask'} inert={answered}><div>
      <p>{q}<IconButton icon="info" label={`About ${h.title.toLowerCase()}`} onClick={() => setHelp(true)} /></p>
      <Choice label={q} options={OPTIONS[topic].map((o, i) => [i as Answer, o] as const)} value={value} onChange={onPick} />
      {help && <Sheet title={h.title} onClose={() => setHelp(false)}><p>{h.what}</p><p>{h.pick}</p><h3>What the app does with it</h3><p>{h.use}</p></Sheet>}
    </div></div>
  )
}
