import { useState } from 'react'
import type { Exercise } from '../domain/types'
import { BARS, PLATES, barFor, loadsOneEnd, platesFor, totalOf } from '../domain/plates'
import { saveExercise } from '../data/actions'
import { Choice, Sheet, fmt } from './common'

/** What was last put on here, so opening it again carries on instead of starting over. */
export interface Loaded { exerciseId: string; total: number; side: number[] }

/** Tap the plates on one side and the app adds up both sides and the bar. Starts empty: a weight already in the field is only offered, never added to. */
export function PlateSheet({ ex, unit, now, loaded, onUse, onClose }: { ex: Exercise; unit: 'lb' | 'kg'; now: number | null; loaded?: Loaded; onUse(l: Loaded): void; onClose(): void }) {
  const [bar, setBar] = useState(barFor(ex, unit))
  const [oneEnd, setOneEnd] = useState(loadsOneEnd(ex))
  const [side, setSide] = useState<number[]>(() => (loaded && loaded.exerciseId === ex.id && loaded.total === now ? loaded.side : []))
  const machine = ex.equipment === 'machine'
  const thing = machine ? 'machine' : 'bar'
  const sides = oneEnd ? 1 : 2
  const total = totalOf(side, bar, sides)
  const each = totalOf(side, 0, 1)
  const bars = BARS[unit].includes(bar) ? BARS[unit] : [...BARS[unit], bar].sort((a, b) => a - b)
  const offer = !side.length && now ? platesFor(now, bar, unit, sides) : null
  const use = () => { if (bar !== barFor(ex, unit) || oneEnd !== loadsOneEnd(ex)) saveExercise({ ...ex, bar, oneEnd }); onUse({ exerciseId: ex.id, total, side }); onClose() }
  return (
    <Sheet title="Add up plates" onClose={onClose} footer={<><button type="button" className="quiet" disabled={!side.length} onClick={() => setSide([])}>Clear</button><button type="button" className="main wide" disabled={total <= 0} onClick={use}>Use {fmt(total)} {unit}</button></>}>
      <p className="total"><b className="num">{fmt(total)}</b> {unit}</p>
      <p className="sum">{oneEnd ? `${fmt(each)} in plates` : `${fmt(each)} + ${fmt(each)} in plates`}{bar ? ` + ${fmt(bar)} ${thing}` : `, ${thing} not counted`}</p>
      <div className="loaded" role="status" aria-label={oneEnd ? 'Plates on' : 'Plates on each side'}>
        {side.length ? [...side].sort((a, b) => b - a).map((p, i) => <button type="button" key={i} aria-label={`Take off ${p}`} style={{ height: 34 + 34 * (p / PLATES[unit][0]!) }} onClick={() => { const at = side.indexOf(p); setSide(side.filter((_, j) => j !== at)) }}>{p}</button>)
          : offer?.length ? <button type="button" className="offer" onClick={() => setSide(offer)}>Show the plates for {fmt(now)} {unit}</button> : <span>{oneEnd ? 'Tap every plate you put on.' : 'Tap the plates on one side. The other side is counted for you.'}</span>}
      </div>
      <h3>{oneEnd ? 'Which plates are on it?' : 'How much weight is on one side?'}</h3>
      <div className="plates">{PLATES[unit].map((p) => <button type="button" key={p} aria-label={oneEnd ? `Add ${p}` : `Add ${p} to each side`} onClick={() => side.length < 14 && setSide([...side, p])}>{p}</button>)}</div>
      <h3>Where do the plates go?</h3>
      <Choice label="Where the plates go" options={[[2, 'Both sides'], [1, 'One spot']] as const} value={sides} onChange={(v) => setOneEnd(v === 1)} />
      <h3>{machine ? 'How much does the machine weigh when empty?' : 'How much does the bar weigh?'}</h3>
      <div className="bars"><Choice label={machine ? 'Machine weight' : 'Bar weight'} options={bars.map((b) => [b, b ? String(b) : machine ? '0' : 'None'] as const)} value={bar} onChange={(b) => setBar(Number(b))} /></div>
      <p className="hint">The app remembers these for {ex.name}.</p>
    </Sheet>
  )
}
