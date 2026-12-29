import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { EQUIPMENT, MUSCLES, type Exercise, type Muscle } from '../domain/types'
import { incrementFor } from '../domain/progression'
import { newId } from '../domain/id'
import { db, exerciseIn } from '../data/db'
import { deleteExercise, saveExercise } from '../data/actions'
import { ProgressChart } from './Progress'
import { Icon, IconButton, Sheet, Tag, cap, fmt, go, shortDate, useExercises, useSettings } from './common'

const LOAD: Record<string, string> = { bodyweight: 'Bodyweight only', weighted: 'Bodyweight + added load', assisted: 'Assisted (less is harder)', smith: 'Smith machine' }
export const equipmentName = (e: string) => LOAD[e] ?? cap(e)

function useLastUsed() {
  return useLiveQuery(async () => {
    const m = new Map<string, number>()
    await db.workouts.each((w) => w.entries.forEach((e) => e.sets.forEach((s) => { if (s.status === 'done' && s.doneAt && s.doneAt > (m.get(e.exerciseId) ?? 0)) m.set(e.exerciseId, s.doneAt) })))
    return m
  }, [])
}

/** Searchable list. Recently used exercises come first. */
function ExerciseList({ muscle, setMuscle, onPick, picked, first, top }: { muscle: Muscle | null; setMuscle(m: Muscle | null): void; onPick(e: Exercise): void; picked?: string[]; /** Listed before the rest, so copied picks can be seen and unticked. */ first?: string[]; /** Shown until the user searches. */ top?: React.ReactNode }) {
  const map = useExercises()
  const used = useLastUsed()
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState(false)
  const rows = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return [...(map?.values() ?? [])]
      .filter((e) => (!muscle || e.muscle === muscle) && words.every((w) => `${e.name} ${e.equipment} ${e.muscle}`.toLowerCase().includes(w)))
      .sort((a, b) => Number(first?.includes(b.id) ?? 0) - Number(first?.includes(a.id) ?? 0) || (used?.get(b.id) ?? 0) - (used?.get(a.id) ?? 0) || a.name.localeCompare(b.name))
  }, [map, used, q, muscle, first])
  const create = <li key="create"><button type="button" className="row" onClick={() => setCreating(true)}><span className="mark"><Icon name="plus" /></span><span><b>{q.trim() ? `Create "${q.trim()}"` : 'Create your own'}</b></span></button></li>
  return (
    <>
      <div className="search"><input type="search" id="exercise-search" aria-label="Search exercises" placeholder="Search exercises" value={q} enterKeyHint="search" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></div>
      <div className="chips" role="group" aria-label="Muscle">
        <button type="button" aria-pressed={!muscle} onClick={() => setMuscle(null)}>All</button>
        {MUSCLES.map((m) => <button type="button" key={m} aria-pressed={m === muscle} onClick={() => setMuscle(m === muscle ? null : m)}>{cap(m)}</button>)}
      </div>
      {!q.trim() && top}
      <ul className="rows">
        {!q.trim() && create}
        {rows.map((e) => {
          const at = picked?.indexOf(e.id) ?? -1
          return (
            <li key={e.id}><button type="button" className="row" aria-pressed={picked ? at >= 0 : undefined} onClick={() => onPick(e)}>
              {picked && <span className={`mark ${at >= 0 ? 'on' : ''}`}>{at >= 0 ? at + 1 : ''}</span>}
              <span><b>{e.name}</b><small>{cap(e.muscle)}, {equipmentName(e.equipment).toLowerCase()}{e.custom ? ', custom' : ''}{used?.get(e.id) ? `. Last ${shortDate(used.get(e.id))}` : ''}</small></span>
            </button></li>
          )
        })}
        {q.trim() && create}
      </ul>
      {creating && <ExerciseForm start={{ id: newId(), name: q.trim(), muscle: muscle ?? 'chest', equipment: 'machine', custom: true }} onClose={() => setCreating(false)} onSaved={onPick} />}
    </>
  )
}

/** Another day whose exercises can be picked in one tap. */
export interface PickSource { id: string; label: string; exerciseIds: string[] }

export function ExercisePicker({ title, start, many, onDone, onClose, extra, sources = [] }: { title: string; start?: Muscle; many?: boolean; /** `sourceId` is the day that was copied, if any. */ onDone(ids: string[], sourceId?: string): void; onClose(): void; extra?: React.ReactNode; sources?: PickSource[] }) {
  const [muscle, setMuscle] = useState<Muscle | null>(start ?? null)
  const [ids, setIds] = useState<string[]>([])
  const [source, setSource] = useState<PickSource>()
  // Copying a day only fills in the picks, so single exercises can still be added or unticked before saving.
  const copy = (s: PickSource) => {
    const rest = ids.filter((x) => !source?.exerciseIds.includes(x))
    const same = s.id === source?.id
    setSource(same ? undefined : s)
    setIds(same ? rest : [...new Set([...rest, ...s.exerciseIds])])
  }
  const copyRow = sources.length > 0 && (
    <div className="copyday"><p>Copy a day</p><div className="chips" role="group" aria-label="Copy a day">{sources.map((s) => <button type="button" key={s.id} aria-pressed={s.id === source?.id} onClick={() => copy(s)}>{s.label}</button>)}</div></div>
  )
  return (
    <Sheet full title={title} onClose={onClose} footer={<>{extra}<button type="button" className="main" disabled={!ids.length} onClick={() => { onDone(ids, source?.id); onClose() }}>{many ? `Add ${ids.length || ''}`.trim() : 'Use this one'}</button></>}>
      <ExerciseList top={copyRow} first={source?.exerciseIds} muscle={muscle} setMuscle={setMuscle} picked={ids} onPick={(e) => setIds((p) => (p.includes(e.id) ? p.filter((x) => x !== e.id) : many ? [...p, e.id] : [e.id]))} />
    </Sheet>
  )
}

function ExerciseForm({ start, onClose, onSaved }: { start: Exercise; onClose(): void; onSaved?(e: Exercise): void }) {
  const { unit } = useSettings()
  const map = useExercises()
  const [e, set] = useState(start)
  const name = e.name.trim()
  const clash = [...(map?.values() ?? [])].some((x) => x.id !== e.id && x.name.toLowerCase() === name.toLowerCase())
  return (
    <Sheet title={start.name ? 'Exercise details' : 'New exercise'} onClose={onClose} footer={<><button type="button" className="quiet" onClick={onClose}>Cancel</button><button type="button" className="main" disabled={!name || clash} onClick={async () => { const done = { ...e, name }; await saveExercise(done); onSaved?.(done); onClose() }}>Save</button></>}>
      {e.custom && <>
        <label className="field">Name<input id="ex-name" autoFocus value={e.name} onChange={(x) => set({ ...e, name: x.target.value })} /></label>
        {clash && <p className="hint">You already have one with this name.</p>}
        <label className="field">Muscle<select id="ex-muscle" value={e.muscle} onChange={(x) => set({ ...e, muscle: x.target.value as Muscle })}>{MUSCLES.map((m) => <option key={m} value={m}>{cap(m)}</option>)}</select></label>
        <label className="field">How it's loaded<select id="ex-equipment" value={e.equipment} onChange={(x) => set({ ...e, equipment: x.target.value as Exercise['equipment'] })}>{EQUIPMENT.map((m) => <option key={m} value={m}>{equipmentName(m)}</option>)}</select></label>
      </>}
      {e.equipment !== 'bodyweight' && <label className="field">Smallest weight jump ({unit})<input id="ex-step" inputMode="decimal" placeholder={String(incrementFor({ ...e, increment: undefined }, unit))} defaultValue={e.increment ?? ''} onChange={(x) => { const n = parseFloat(x.target.value); set({ ...e, increment: n > 0 ? n : undefined }) }} /></label>}
      <label className="field">Pinned note<textarea id="ex-note" rows={3} placeholder="Seat height, grip, cues" value={e.note ?? ''} onChange={(x) => set({ ...e, note: x.target.value || undefined })} /></label>
    </Sheet>
  )
}

export function ExercisesView() {
  const [muscle, setMuscle] = useState<Muscle | null>(null)
  return <main><header className="top"><h1>Exercises</h1><button type="button" className="quiet small" onClick={() => go('progress')}><Icon name="chart" />Progress</button></header><ExerciseList muscle={muscle} setMuscle={setMuscle} onPick={(e) => go(`exercise-${e.id}`)} /></main>
}

/** Newest first. */
export function History({ exerciseId }: { exerciseId: string }) {
  const rows = useLiveQuery(async () => {
    const mesos = new Map((await db.mesos.toArray()).map((m) => [m.id, m.name]))
    const out: { id: string; at: number; where: string; sets: string; note?: string }[] = []
    await db.workouts.each((w) => w.entries.forEach((e) => {
      const done = e.sets.filter((s) => s.status === 'done')
      if (e.exerciseId !== exerciseId || !done.length) return
      out.push({ id: e.id, at: Math.max(...done.map((s) => s.doneAt ?? 0)), where: `${mesos.get(w.mesoId) ?? ''}, week ${w.week}`, note: e.note, sets: done.map((s) => (s.weight === null ? `${s.reps}` : `${fmt(s.weight)} × ${s.reps}`)).join(',  ') })
    }))
    return out.sort((a, b) => b.at - a.at)
  }, [exerciseId])
  if (!rows) return null
  if (!rows.length) return <p className="hint">No sets logged yet.</p>
  return <ul className="history">{rows.map((r) => <li key={r.id}><small>{shortDate(r.at)}. {r.where}</small><b className="num">{r.sets}</b>{r.note && <p>{r.note}</p>}</li>)}</ul>
}

export function ExerciseView({ id }: { id: string }) {
  const map = useExercises()
  const [edit, setEdit] = useState(false)
  const [msg, setMsg] = useState('')
  if (!map) return null
  const e = exerciseIn(map, id)
  return (
    <main>
      <header className="top"><IconButton icon="back" label="Back" onClick={() => history.back()} /><h1>{e.name}</h1></header>
      <div className="pad">
        <p className="meta"><Tag muscle={e.muscle} /> {equipmentName(e.equipment)}</p>
        {e.note && <p className="pinned"><Icon name="pin" />{e.note}</p>}
        <div className="actions"><button type="button" className="quiet" onClick={() => setEdit(true)}>Edit</button>
          {e.custom && map.has(id) && <button type="button" className="quiet danger" onClick={async () => { if (await deleteExercise(id)) go('exercises'); else setMsg("This one is part of a meso or template, so it can't be deleted.") }}>Delete</button>}</div>
        {msg && <p className="hint" role="status">{msg}</p>}
        <ProgressChart exercise={e} />
        <h2>History</h2>
        <History exerciseId={id} />
      </div>
      {edit && <ExerciseForm start={e} onClose={() => setEdit(false)} />}
    </main>
  )
}
