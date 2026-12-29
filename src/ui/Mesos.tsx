import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { MUSCLES, type Meso, type Muscle, type PlanDay, type PlanSlot, type Priority, type SetType } from '../domain/types'
import { db, exerciseIn, type ExerciseMap } from '../data/db'
import { autoBackup } from './backup'
import { byWeekday, copyMeso, createDraft, deleteMeso, endMeso, newSlot, saveTemplate, startMeso } from '../data/actions'
import { STARTERS, type Starter } from '../data/starters'
import { newId } from '../domain/id'
import { ExercisePicker } from './Exercises'
import { Choice, Confirm, DAYS, Icon, IconButton, Menu, SET_TYPE, Sheet, SortList, Tag, TextSheet, cap, fmt, go, moved, shortDate, useExercises } from './common'

const shape = (m: { weeks: number; days: PlanDay[] }) => `${m.weeks} weeks, ${m.days.length} ${m.days.length === 1 ? 'day' : 'days'} a week`
type Dialog = 'new' | 'menu' | 'rename' | 'note' | 'delete' | 'end' | 'copy' | 'template' | null

export function MesosView() {
  const mesos = useLiveQuery(() => db.mesos.toArray(), [])
  const templates = useLiveQuery(() => db.templates.toArray(), [])
  const [dialog, open] = useState<Dialog>(null)
  const [meso, pick] = useState<Meso | null>(null)
  const [tpl, setTpl] = useState<string | null>(null)
  const [starter, setStarter] = useState<Starter | null>(null)
  if (!mesos || !templates) return null
  const close = () => open(null)
  const by = (s: Meso['status']) => mesos.filter((m) => m.status === s).sort((a, b) => (b.finishedAt ?? b.startedAt ?? b.createdAt) - (a.finishedAt ?? a.startedAt ?? a.createdAt))
  const draft = async (from?: Parameters<typeof createDraft>[0]) => go(`plan-${await createDraft(from)}`)
  const Section = ({ title, list }: { title: string; list: Meso[] }) => list.length > 0 && (
    <section><h2>{title}</h2><ul className="rows">{list.map((m) => (
      <li key={m.id}><button type="button" className="row" onClick={() => go(m.status === 'draft' ? `plan-${m.id}` : m.status === 'active' ? 'workout' : `meso-${m.id}`)}><span><b>{m.name || 'Untitled plan'}</b><small>{shape(m)}{m.finishedAt ? `. Finished ${shortDate(m.finishedAt)}` : ''}</small></span></button>
        <IconButton icon="more" label={`Options for ${m.name || 'untitled plan'}`} onClick={() => { pick(m); open('menu') }} /></li>))}</ul></section>
  )
  const template = templates.find((t) => t.id === tpl)
  return (
    <main>
      <header className="top"><h1>Mesos</h1><button type="button" className="main small" onClick={() => open('new')}><Icon name="plus" />New meso</button></header>
      {!mesos.length && !templates.length && <div className="empty"><p>Pick a starter template below, or plan your own.</p><button type="button" className="main" onClick={() => draft()}>Plan a meso</button></div>}
      <Section title="Current" list={by('active')} />
      <Section title="Drafts" list={by('draft')} />
      <Section title="Completed" list={by('done')} />
      {templates.length > 0 && <section><h2>Templates</h2><ul className="rows">{templates.map((t) => (
        <li key={t.id}><button type="button" className="row" onClick={() => draft(t)}><span><b>{t.name}</b><small>{shape(t)}. Tap to plan from it</small></span></button>
          <IconButton icon="more" label={`Options for template ${t.name}`} onClick={() => { setTpl(t.id); open('template') }} /></li>))}</ul></section>}
      <section><h2>Starter templates</h2><ul className="rows">{STARTERS.map((s) => (
        <li key={s.id}><button type="button" className="row" onClick={() => setStarter(s)}><span><b>{s.name}</b><small>{shape(s)}</small><small>{s.about}</small></span></button></li>))}</ul></section>

      {starter && <StarterSheet starter={starter} onClose={() => setStarter(null)} onUse={() => draft(starter)} />}
      {dialog === 'new' && <Menu title="New meso" onClose={close} items={[
        { label: 'Start from scratch', onClick: () => draft() },
        ...by('done').concat(by('active')).slice(0, 5).map((m) => ({ label: `Copy ${m.name}`, onClick: () => { pick(m); open('copy') } })),
        ...templates.map((t) => ({ label: `Template: ${t.name}`, onClick: () => draft(t) })),
      ]} />}
      {dialog === 'template' && template && <Menu title={template.name} onClose={close} items={[{ label: 'Plan from this', onClick: () => draft(template) }, { label: 'Delete template', danger: true, onClick: () => db.templates.delete(template.id) }]} />}
      {meso && <>
        {dialog === 'menu' && <Menu title={meso.name || 'Untitled plan'} onClose={close} items={[
          meso.status !== 'draft' && { label: 'Summary', onClick: () => go(`meso-${meso.id}`) },
          { label: 'Rename', onClick: () => open('rename') }, { label: 'Meso note', onClick: () => open('note') },
          { label: 'Copy to a new meso', onClick: () => (meso.status === 'draft' ? copyMeso(meso).then((id) => go(`plan-${id}`)) : open('copy')) },
          { label: 'Save as template', onClick: () => saveTemplate(meso) },
          meso.status === 'active' && { label: 'End meso', onClick: () => open('end') },
          { label: 'Delete', danger: true, onClick: () => open('delete') }]} />}
        {dialog === 'rename' && <TextSheet title="Rename meso" label="Name" value={meso.name} onClose={close} onSave={(name) => name && db.mesos.update(meso.id, { name })} />}
        {dialog === 'note' && <TextSheet title="Meso note" label="Note" multiline value={meso.note ?? ''} onClose={close} onSave={(note) => db.mesos.update(meso.id, { note })} />}
        {dialog === 'copy' && <CopySheet meso={meso} onClose={close} />}
        {dialog === 'end' && <Confirm title="End this meso?" body="It moves to your completed mesos with everything logged so far." action="End meso" onClose={close} onYes={() => endMeso(meso.id)} />}
        {dialog === 'delete' && <Confirm title={`Delete ${meso.name || 'this plan'}?`} body={meso.status === 'draft' ? "This can't be undone." : "Every workout logged in it is deleted too. This can't be undone."} action="Delete" onClose={close} onYes={() => deleteMeso(meso.id)} />}
      </>}
    </main>
  )
}

function StarterSheet({ starter, onUse, onClose }: { starter: Starter; onUse(): void; onClose(): void }) {
  const map = useExercises()
  const [busy, setBusy] = useState(false)
  if (!map) return null
  return (
    <Sheet title={starter.name} onClose={onClose} footer={<button type="button" className="main" disabled={busy} onClick={() => { setBusy(true); onUse() }}>Use this plan</button>}>
      <p>{shape(starter)}. You can change anything before you start.</p>
      {starter.days.map((d) => <section key={d.id} className="peek"><h3>{DAYS[d.weekday]}, {d.name}</h3><ul>{d.slots.map((s) => <li key={s.id}><span>{exerciseIn(map, s.exerciseId).name}</span><small>{s.sets} sets</small></li>)}</ul></section>)}
    </Sheet>
  )
}

function CopySheet({ meso, onClose }: { meso: Meso; onClose(): void }) {
  const weeks = useLiveQuery(async () => [...new Set((await db.workouts.where({ mesoId: meso.id }).toArray()).filter((w) => w.status === 'done').map((w) => w.week))].sort((a, b) => a - b), [meso.id])
  const [week, setWeek] = useState<number>()
  if (!weeks) return null
  const chosen = week ?? weeks[Math.floor((weeks.length - 1) / 2)]
  return (
    <Sheet title={`Copy ${meso.name}`} onClose={onClose} footer={<button type="button" className="main" onClick={async () => { const id = await copyMeso(meso, chosen); onClose(); go(`plan-${id}`) }}>Copy and edit</button>}>
      {weeks.length ? <><p>Which week should the exercises and set counts come from?</p><Choice label="Week" options={weeks.map((w) => [w, `Week ${w}`] as const)} value={chosen} onChange={(v) => setWeek(v)} /></> : <p>Nothing is logged yet, so this copies the plan.</p>}
    </Sheet>
  )
}

const PRIORITY: readonly (readonly [Priority, string])[] = [['maintain', 'Maintain'], ['grow', 'Grow'], ['emphasize', 'Emphasize']]
export function PrioritySheet({ meso, map, onClose }: { meso: Meso; map: ExerciseMap; onClose(): void }) {
  const used = new Set(meso.days.flatMap((d) => d.slots.map((s) => exerciseIn(map, s.exerciseId).muscle)))
  const set = (m: Muscle, p: Priority) => db.mesos.where({ id: meso.id }).modify((x) => { x.priorities = { ...x.priorities, [m]: p } })
  return (
    <Sheet title="Muscle priorities" onClose={onClose}>
      <p className="hint">Maintain never adds sets. Emphasize adds them sooner when you're recovering well.</p>
      {!used.size && <p>Add exercises first.</p>}
      {MUSCLES.filter((m) => used.has(m)).map((m) => <div className="priority" key={m}><Tag muscle={m} /><Choice label={cap(m)} options={PRIORITY} value={meso.priorities[m] ?? 'grow'} onChange={(p) => set(m, p)} /></div>)}
    </Sheet>
  )
}

export function PlanView({ id }: { id: string }) {
  const meso = useLiveQuery(() => db.mesos.get(id), [id])
  const map = useExercises()
  const [dayId, setDay] = useState<string>()
  const [sheet, open] = useState<'add' | 'day' | 'priorities' | 'start' | null>(null)
  const [slot, setSlot] = useState<PlanSlot | null>(null)
  const [addTo, setAddTo] = useState<string>()
  const [problem, setProblem] = useState('')
  const [swapping, setSwapping] = useState<PlanSlot | null>(null)
  if (!meso || !map) return null
  if (meso.status !== 'draft') return <main><header className="top"><h1>{meso.name}</h1></header><p className="pad">This meso has started. <a href="#workout">Go to the workout</a></p></main>
  const day = meso.days.find((d) => d.id === dayId) ?? meso.days[0]
  const edit = (fn: (days: PlanDay[]) => PlanDay[]) => db.mesos.where({ id }).modify((m) => { m.days = byWeekday(fn(m.days)) })
  /** Adds to the day the picker was opened on. Another tab may have removed that day or started the meso meanwhile. */
  const add = async (ids: string[], sourceId?: string) => {
    let saved = false
    try {
      await db.mesos.where({ id }).modify((m) => {
        const target = m.days.find((d) => d.id === addTo)
        if (!target || m.status !== 'draft') return
        const from = m.days.find((d) => d.id === sourceId)?.slots ?? []
        target.slots.push(...ids.map((x) => { const s = from.find((y) => y.exerciseId === x); return newSlot(x, s?.setType, s?.sets) }))
        saved = true
      })
    } catch { /* reported below */ }
    setProblem(saved ? '' : "Those exercises weren't added, because this plan changed in another tab. Check the day and add them again.")
  }
  const slots = (fn: (s: PlanSlot[]) => PlanSlot[]) => edit((ds) => ds.map((d) => (d.id === day?.id ? { ...d, slots: fn(d.slots) } : d)))
  const patch = (s: PlanSlot, p: Partial<PlanSlot>) => { slots((all) => all.map((x) => (x.id === s.id ? { ...x, ...p } : x))); setSlot((c) => c && { ...c, ...p }) }
  const total = new Map<Muscle, number>()
  for (const d of meso.days) for (const s of d.slots) { const m = exerciseIn(map, s.exerciseId).muscle; total.set(m, (total.get(m) ?? 0) + s.sets) }
  const emptyDays = meso.days.filter((d) => !d.slots.length)
  return (
    <main className="plan">
      <header className="top"><IconButton icon="back" label="Back to mesos" onClick={() => go('mesos')} />
        <input id="plan-name" className="title" aria-label="Meso name" placeholder="Name this meso" defaultValue={meso.name} onBlur={(e) => db.mesos.update(id, { name: e.target.value.trim() })} />
        <button type="button" className="quiet small" onClick={() => open('priorities')}>Priorities</button></header>
      <div className="days" role="group" aria-label="Training days">
        {meso.days.map((d) => <button type="button" key={d.id} aria-pressed={d.id === day?.id} onClick={() => setDay(d.id)}>{DAYS[d.weekday]}<small>{d.slots.length}</small></button>)}
        {meso.days.length < 7 && <button type="button" aria-label="Add a day" onClick={() => { const n = { id: newId(), name: `Day ${meso.days.length + 1}`, weekday: [1, 2, 3, 4, 5, 6, 0].find((w) => !meso.days.some((d) => d.weekday === w)) ?? 1, slots: [] }; edit((ds) => [...ds, n]); setDay(n.id) }}><Icon name="plus" /></button>}
      </div>
      {day && <>
        <button type="button" className="dayname" onClick={() => open('day')}>{day.name}<small>Rename or change day</small></button>
        {day.slots.length ? (
          <SortList items={day.slots} name={(s) => exerciseIn(map, s.exerciseId).name} onMove={(a, b) => slots((all) => moved(all, a, b))}>{(s) => {
            const e = exerciseIn(map, s.exerciseId)
            return <><button type="button" className="row" onClick={() => setSlot(s)}><span><Tag muscle={e.muscle} /><b>{e.name}</b><small>{s.sets} {s.sets === 1 ? 'set' : 'sets'}{s.setType !== 'straight' ? `, ${SET_TYPE[s.setType].toLowerCase()}` : ''}</small></span></button><IconButton icon="swap" label={`Swap ${e.name}`} onClick={() => setSwapping(s)} /></>
          }}</SortList>
        ) : <p className="empty">No exercises on this day yet.</p>}
        <button type="button" className="add" onClick={() => { setAddTo(day.id); setProblem(''); open('add') }}><Icon name="plus" />Add exercises</button>
        {problem && <p className="hint pad" role="alert">{problem}</p>}
      </>}
      {total.size > 0 && <section className="volume"><h2>Sets per week</h2>{MUSCLES.filter((m) => total.has(m)).map((m) => <div key={m}><Tag muscle={m} /><i style={{ width: `${Math.min(100, total.get(m)! * 4)}%` }} /><b className="num">{total.get(m)}</b></div>)}</section>}
      <div className="bottombar"><button type="button" className="main wide" disabled={!meso.days.length || emptyDays.length > 0} onClick={() => open('start')}>Start meso</button>{emptyDays.length > 0 && total.size > 0 && <p className="hint">Add exercises to {emptyDays.map((d) => DAYS[d.weekday]).join(', ')}, or remove the day.</p>}</div>

      {sheet === 'add' && <ExercisePicker title="Add exercises" many onClose={() => open(null)} onDone={add} sources={meso.days.filter((d) => d.id !== day?.id && d.slots.length).map((d) => ({ id: d.id, label: `${DAYS[d.weekday]}, ${d.slots.length}`, exerciseIds: [...new Set(d.slots.map((s) => s.exerciseId))] }))} />}
      {swapping && <ExercisePicker title="Swap for" start={exerciseIn(map, swapping.exerciseId).muscle} onClose={() => setSwapping(null)} onDone={([x]) => x && patch(swapping, { exerciseId: x })} />}
      {sheet === 'day' && day && <DaySheet day={day} onClose={() => open(null)} onSave={(p) => edit((ds) => ds.map((d) => (d.id === day.id ? { ...d, ...p } : d)))} onRemove={meso.days.length > 1 ? () => edit((ds) => ds.filter((d) => d.id !== day.id)) : undefined} />}
      {sheet === 'priorities' && <PrioritySheet meso={meso} map={map} onClose={() => open(null)} />}
      {sheet === 'start' && <StartSheet meso={meso} onClose={() => open(null)} />}
      {slot && <Sheet title={exerciseIn(map, slot.exerciseId).name} onClose={() => setSlot(null)} footer={<><button type="button" className="quiet danger" onClick={() => { slots((all) => all.filter((x) => x.id !== slot.id)); setSlot(null) }}>Remove</button><button type="button" className="main" onClick={() => setSlot(null)}>Done</button></>}>
        <h3>Sets in week 1</h3><Choice label="Sets" options={[1, 2, 3, 4, 5, 6].map((n) => [n, String(n)] as const)} value={slot.sets} onChange={(sets) => patch(slot, { sets })} />
        <h3>Set type</h3><Choice label="Set type" options={Object.entries(SET_TYPE) as [SetType, string][]} value={slot.setType} onChange={(setType) => patch(slot, { setType })} />
      </Sheet>}
    </main>
  )
}

function DaySheet({ day, onSave, onRemove, onClose }: { day: PlanDay; onSave(p: Partial<PlanDay>): void; onRemove?: () => void; onClose(): void }) {
  const [name, setName] = useState(day.name)
  const [weekday, setWeekday] = useState(day.weekday)
  return (
    <Sheet title="Training day" onClose={onClose} footer={<>{onRemove && <button type="button" className="quiet danger" onClick={() => { onRemove(); onClose() }}>Remove day</button>}<button type="button" className="main" onClick={() => { onSave({ name: name.trim() || day.name, weekday }); onClose() }}>Save</button></>}>
      <label className="field">Name<input id="day-name" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <h3>Day of the week</h3><Choice label="Day of the week" options={DAYS.map((d, i) => [i, d] as const)} value={weekday} onChange={(v) => setWeekday(v)} />
    </Sheet>
  )
}

function StartSheet({ meso, onClose }: { meso: Meso; onClose(): void }) {
  const [name, setName] = useState(meso.name || meso.days.map((d) => d.name).join(', '))
  const [weeks, setWeeks] = useState(meso.weeks)
  const [deload, setDeload] = useState(meso.deload)
  const [busy, setBusy] = useState(false)
  const active = useLiveQuery(() => db.mesos.where({ status: 'active' }).first(), [])
  return (
    <Sheet title="Start meso" onClose={onClose} footer={<button type="button" className="main" disabled={!name.trim() || busy} onClick={async () => { setBusy(true); await startMeso(meso.id, { name: name.trim(), weeks, deload }); void autoBackup(); onClose(); go('workout') }}>{active ? 'End current and start' : 'Start'}</button>}>
      <label className="field">Name<input id="start-name" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <h3>Weeks{deload ? ', including the deload' : ''}</h3><Choice label="Weeks" options={[4, 5, 6, 7, 8].map((n) => [n, String(n)] as const)} value={weeks} onChange={(v) => setWeeks(v)} />
      <label className="check"><input type="checkbox" checked={deload} onChange={(e) => setDeload(e.target.checked)} />Make the last week a deload</label>
      {active && <p className="hint">{active.name} is still running. Starting this one moves it to your completed mesos.</p>}
    </Sheet>
  )
}

export function MesoView({ id }: { id: string }) {
  const meso = useLiveQuery(() => db.mesos.get(id), [id])
  const workouts = useLiveQuery(() => db.workouts.where({ mesoId: id }).toArray(), [id])
  const map = useExercises()
  if (!meso || !workouts || !map) return null
  const done = workouts.filter((w) => w.status === 'done')
  const muscles = new Map<Muscle, number>()
  const lifts = new Map<string, { week: number; weight: number | null; reps: number }[]>()
  let sets = 0
  for (const w of [...done].sort((a, b) => a.week - b.week || a.day - b.day)) for (const e of w.entries) {
    const good = e.sets.filter((s) => s.status === 'done')
    if (!good.length) continue
    sets += good.length
    const m = exerciseIn(map, e.exerciseId).muscle
    muscles.set(m, (muscles.get(m) ?? 0) + good.length)
    // The deload is light on purpose, so it stays out of the progress line.
    if (w.deload) continue
    const top = good.reduce((a, b) => ((b.weight ?? 0) > (a.weight ?? 0) || (b.weight === a.weight && (b.reps ?? 0) > (a.reps ?? 0)) ? b : a))
    lifts.set(e.exerciseId, [...(lifts.get(e.exerciseId) ?? []), { week: w.week, weight: top.weight, reps: top.reps ?? 0 }])
  }
  const most = Math.max(1, ...muscles.values())
  const late = schedule(meso, workouts, Date.now()).filter((s) => isLate(s) && done.some((w) => w.week === s.week && w.day === s.day)).length
  const set = (s: { weight: number | null; reps: number }) => (s.weight === null ? `${s.reps} reps` : `${fmt(s.weight)} × ${s.reps}`)
  return (
    <main>
      <header className="top"><IconButton icon="back" label="Back to mesos" onClick={() => go('mesos')} /><h1>{meso.name}</h1></header>
      <div className="pad">
        <p className="meta">{shortDate(meso.startedAt)}{meso.finishedAt ? ` to ${shortDate(meso.finishedAt)}` : ', still running'}</p>
        <dl className="figures"><div><dd className="num">{done.length}</dd><dt>workouts</dt></div><div><dd className="num">{sets}</dd><dt>sets</dt></div><div><dd className="num">{lifts.size}</dd><dt>exercises</dt></div></dl>
        {meso.note && <p>{meso.note}</p>}
        <h2>Workouts</h2>
        {late > 0 && <p>{late} {late === 1 ? 'was' : 'were'} done later than planned, and still counted.</p>}
        <Calendar meso={meso} workouts={workouts} onOpen={(w) => go(`log-${w}`)} />
      </div>
      {muscles.size > 0 && <section className="volume"><h2>Sets by muscle</h2>{MUSCLES.filter((m) => muscles.has(m)).map((m) => <div key={m}><Tag muscle={m} /><i style={{ width: `${(muscles.get(m)! / most) * 100}%` }} /><b className="num">{muscles.get(m)}</b></div>)}</section>}
      {lifts.size > 0 && <section><h2>Top sets, first to last</h2><ul className="rows">{[...lifts].map(([x, l]) => <li key={x}><button type="button" className="row" onClick={() => go(`exercise-${x}`)}><span><b>{exerciseIn(map, x).name}</b><small className="num">{set(l[0]!)}{l.length > 1 ? `  to  ${set(l.at(-1)!)}` : ''}</small></span></button></li>)}</ul></section>}
    </main>
  )
}

import { isLate, schedule, weekdayOf } from '../domain/schedule'
import { targetRir } from '../domain/progression'
import type { Workout } from '../domain/types'
export function Calendar({ meso, workouts, current, onOpen }: { meso: Meso; workouts: Workout[]; current?: string; onOpen(id: string): void }) {
  const slots = schedule(meso, workouts, Date.now())
  return (
    <div className="scroll"><table className="cal"><thead><tr>{Array.from({ length: meso.weeks }, (_, i) => { const rir = targetRir(i + 1, meso.weeks, meso.deload); return <th key={i} scope="col">{rir === null ? 'Deload' : `Wk ${i + 1}`}<small>{rir === null ? 'easy' : `${rir} left`}</small></th> })}</tr></thead>
      <tbody>{meso.days.map((d, di) => <tr key={d.id}>{Array.from({ length: meso.weeks }, (_, i) => {
        const w = workouts.find((x) => x.week === i + 1 && x.day === di)
        const state = w?.status === 'open' ? (w.entries.some((e) => e.sets.some((s) => s.status === 'done')) ? 'started' : 'ready') : w?.status ?? 'later'
        const slot = slots.find((x) => x.week === i + 1 && x.day === di)
        const moved = w?.status === 'done' && slot && isLate(slot) ? DAYS[weekdayOf(slot.date)] : undefined
        return <td key={i}><button type="button" className={state} aria-current={w && w.id === current ? 'true' : undefined} disabled={!w} aria-label={`Week ${i + 1} ${DAYS[d.weekday]}, ${state}${moved ? `, done on ${moved}` : ''}`} onClick={() => w && onOpen(w.id)}>{DAYS[d.weekday]}{moved && <small>on {moved}</small>}</button></td>
      })}</tr>)}</tbody></table></div>
  )
}
