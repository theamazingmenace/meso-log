import { schedule } from '../domain/schedule'
import { TodayCard } from './Learn'
import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Entry, Exercise, Feedback, SetRow, SetType, Workout } from '../domain/types'
import { takesPlates } from '../domain/plates'
import { incrementFor, targetRir } from '../domain/progression'
import { addSet, answer, applyIntents, currentEntry, entryFinished, logSet, mapEntry, nextSet, removeSet, reopenSet, setRemaining, setTypeFor, setsLeft, shownReps, shownWeight, skipSet, type VoiceResult } from '../domain/session'
import { parse } from '../voice/parse'
import { listen, speak, speechSupported } from '../voice/speech'
import { db, exerciseIn, type ExerciseMap } from '../data/db'
import { addEntries, closeWorkout, endMeso, reopenWorkout, saveExercise, setWeeks, swapEntry, syncWorkouts, updateWorkout } from '../data/actions'
import { AnswerSheet, Ask } from './Ask'
import { ProgressChart } from './Progress'
import { standing } from '../domain/progress'
import { autoBackup } from './backup'
import { ExercisePicker, History } from './Exercises'
import { Calendar, PrioritySheet } from './Mesos'
import { celebrate } from './celebrate'
import { PlateSheet, type Loaded } from './Plates'
import { Choice, Confirm, DAYS, Icon, IconButton, Menu, SET_TYPE, Sheet, SortList, Tag, TextSheet, fmt, go, moved, useExercises, useSettings } from './common'

type Dialog = { kind: 'calendar' | 'menu' | 'note' | 'bodyweight' | 'reorder' | 'add' | 'skip' | 'finish' | 'priorities' | 'end' | 'rename' } | { kind: 'entry' | 'entry-note' | 'answers' | 'type' | 'history' | 'swap' | 'remove'; entry: Entry } | null

/** You against you. The chart stays folded until it is asked for. */
function Standing({ text, ex }: { text: string; ex: Exercise }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="standing"><button type="button" className="fold" aria-expanded={open} aria-label={`${text}. ${open ? 'Hide' : 'Show'} chart for ${ex.name}`} onClick={() => setOpen(!open)}><Icon name="chart" /><span>{text}</span><Icon name={open ? 'up' : 'down'} /></button>
      {open && <ProgressChart exercise={ex} inside />}</div>
  )
}

/** Scrolling down slides the tab bar away, scrolling up brings it back. */
function useRoomyScroll() {
  useEffect(() => {
    const root = document.documentElement
    // A mouse has room to spare, and no thumb in the way.
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) return
    let last = scrollY
    const f = () => {
      const y = Math.max(0, scrollY), d = y - last
      if (Math.abs(d) < 8) return
      last = y
      root.toggleAttribute('data-roomy', d > 0 && y > 60)
    }
    addEventListener('scroll', f, { passive: true })
    return () => { removeEventListener('scroll', f); root.removeAttribute('data-roomy') }
  }, [])
}

/** With no id, opens the first unfinished workout of the running meso. */
export function WorkoutView({ id }: { id?: string }) {
  const map = useExercises()
  const settings = useSettings()
  const data = useLiveQuery(async () => {
    const asked = id ? await db.workouts.get(id) : undefined
    const meso = asked ? await db.mesos.get(asked.mesoId) : await db.mesos.where({ status: 'active' }).first()
    if (!meso) return { meso: null, all: [], w: undefined }
    const all = await db.workouts.where({ mesoId: meso.id }).toArray()
    all.sort((a, b) => a.week - b.week || a.day - b.day)
    return { meso, all, w: asked ?? all.find((x) => x.status === 'open') }
  }, [id])
  const history = useLiveQuery(() => db.workouts.toArray(), []) ?? []
  const [pickedId, setPicked] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [dialog, open] = useState<Dialog>(null)
  const [todayOnly, setTodayOnly] = useState(false)
  const [mini, setMini] = useState(false)
  useRoomyScroll()
  if (!data || !map) return null
  const { meso, all, w } = data
  if (!meso || !w) return (
    <main><header className="top"><h1>Workout</h1></header><div className="empty"><p>No meso is running. Plan one, then every workout shows up here ready to log.</p><button type="button" className="main" onClick={() => go('mesos')}>Go to mesos</button><p className="lost">Had a log here before?<button type="button" className="quiet small" onClick={() => go('more')}>Restore a backup</button></p></div></main>
  )
  const close = () => open(null)
  const day = meso.days[w.day]
  const rir = targetRir(w.week, meso.weeks, meso.deload)
  const save = (fn: (x: Workout) => Workout) => updateWorkout(w.id, fn)
  const muscleOf = (exerciseId: string) => exerciseIn(map, exerciseId).muscle
  const cur = w.status === 'open' ? currentEntry(w, pickedId) : undefined
  const editSet = w.entries.flatMap((e) => e.sets.map((s) => ({ e, s }))).find((x) => x.s.id === editing)
  const dock = editSet ?? (cur && nextSet(cur) ? { e: cur, s: nextSet(cur)! } : undefined)
  const allDone = w.entries.every((e) => setsLeft(e) === 0)
  const doneSets = w.entries.reduce((n, e) => n + e.sets.filter((s) => s.status === 'done').length, 0)
  const totalSets = w.entries.reduce((n, e) => n + e.sets.length, 0)
  const wrapUp = async () => { setPicked(null); setEditing(null); const over = await closeWorkout(w.id, 'done'); void autoBackup(); go(doneSets ? `finish-${w.id}` : over ? `meso-${meso.id}` : 'workout') }
  const finish = () => (doneSets ? celebrate(wrapUp) : void wrapUp())
  const log = (e: Entry, s: SetRow, weight: number | null, reps: number) => {
    save((x) => logSet(x, e.id, s.id, { weight, reps }))
    const left = e.sets.filter((x) => x.status === 'todo' && x.id !== s.id).length
    setPicked(left ? e.id : null); setEditing(null)
  }
  const trainedBefore = (m: string) => all.some((x) => x.id !== w.id && x.status === 'done' && x.entries.some((e) => muscleOf(e.exerciseId) === m && e.sets.some((s) => s.status === 'done')))

  return (
    <main className={w.status !== 'open' ? 'workout' : mini || !dock ? 'workout docked mini' : 'workout docked'}>
      <header className="top">
        <div className="where"><h1>Week {w.week}, {DAYS[day?.weekday ?? 1]}</h1></div>
        <IconButton icon="calendar" label="All workouts" onClick={() => open({ kind: 'calendar' })} /><IconButton icon="more" label="Workout options" onClick={() => open({ kind: 'menu' })} />
        <progress max={totalSets || 1} value={doneSets} aria-label="Sets done" />
      </header>
      {w.note && <button type="button" className="jot pad" onClick={() => open({ kind: 'note' })}><Icon name="note" />{w.note}</button>}
      {w.status !== 'open' && <div className="notice"><p>{w.status === 'done' ? 'This workout is finished.' : 'You skipped this one.'}</p>{meso.status === 'active' && <button type="button" className="quiet small" onClick={() => reopenWorkout(w.id)}>Reopen</button>}</div>}

      {w.status === 'open' && meso.status === 'active' && w.id === all.find((x) => x.status === 'open')?.id && <TodayCard key={w.id} w={w} slots={schedule(meso, all, Date.now())} map={map} started={doneSets > 0} />}

      {w.entries.map((e, i) => {
        const ex = exerciseIn(map, e.exerciseId)
        const firstOfMuscle = w.entries.findIndex((x) => muscleOf(x.exerciseId) === ex.muscle) === i
        const lastOfMuscle = w.entries.filter((x) => muscleOf(x.exerciseId) === ex.muscle).every(entryFinished) && w.entries.map((x) => muscleOf(x.exerciseId)).lastIndexOf(ex.muscle) === i
        const did = e.sets.some((s) => s.status === 'done')
        const asks = w.status === 'open'
        const line = asks && standing(history, ex, meso.id, settings.unit)
        const give = (p: Feedback) => save((x) => answer(x, e.id, p, (y) => muscleOf(y) === ex.muscle))
        return (
          <article key={e.id} className={dock?.e.id === e.id ? 'entry now' : 'entry'} id={`e-${e.id}`}>
            <header><button type="button" className="name" onClick={() => { setEditing(null); if (setsLeft(e)) setPicked(e.id) }}><Tag muscle={ex.muscle} /><b>{ex.name}</b></button>
              <IconButton icon="more" label={`Options for ${ex.name}`} onClick={() => open({ kind: 'entry', entry: e })} /></header>
            {line && <Standing text={line} ex={ex} />}
            {ex.note && <p className="pinned"><Icon name="pin" />{ex.note}</p>}
            {e.note && <button type="button" className="jot" onClick={() => open({ kind: 'entry-note', entry: e })}><Icon name="note" />{e.note}</button>}
            {asks && firstOfMuscle && !did && trainedBefore(ex.muscle) && <Ask topic="soreness" q={`Sore ${ex.muscle} since last time?`} value={e.feedback.soreness} onPick={(soreness) => give({ soreness })} />}
            <ol className="sets">{e.sets.map((s, n) => (
              <li key={s.id}><button type="button" className={`set ${s.status}`} aria-current={dock?.s.id === s.id ? 'true' : undefined} disabled={w.status !== 'open'}
                onClick={() => { if (s.status === 'skipped') save((x) => reopenSet(x, e.id, s.id)); setPicked(e.id); setEditing(editing === s.id ? null : s.id); setMini(false) }}>
                <span className="n">{n + 1}</span>
                <b className="num">{s.status === 'skipped' ? 'Skipped' : <>{ex.equipment !== 'bodyweight' && <>{ex.equipment === 'weighted' && '+'}{fmt(shownWeight(s))}<i> × </i></>}{fmt(shownReps(s))}</>}</b>
                {s.type !== 'straight' && <em>{s.type === 'myorep' ? 'myo' : 'match'}</em>}
                {s.rir !== undefined && <em>{s.rir} left</em>}
                <span className="tick">{s.status === 'done' && <Icon name="check" />}</span>
              </button></li>))}</ol>
            {e.last && e.last.length > 0 && !entryFinished(e) && <p className="last">Last time: <span className="num">{e.last.map((s) => (s.weight === null ? `${s.reps}` : `${fmt(s.weight)} × ${s.reps}`)).join(', ')}</span></p>}
            {dock?.e.id === e.id && e.reason && e.sets.every((s) => s.status === 'todo') && <p className="last">{e.reason}</p>}
            {asks && entryFinished(e) && did && <Ask topic="joints" q="Any joint pain?" value={e.feedback.joints} onPick={(joints) => give({ joints })} />}
            {asks && lastOfMuscle && did && <Ask topic="pump" q={`How was the ${ex.muscle} pump?`} value={e.feedback.pump} onPick={(pump) => give({ pump })} />}
            {asks && lastOfMuscle && did && <Ask topic="workload" q={`Amount of ${ex.muscle} work?`} value={e.feedback.workload} onPick={(workload) => give({ workload })} />}
          </article>
        )
      })}
      {w.status === 'open' && <div className="pad endcap"><button type="button" className="add" onClick={() => open({ kind: 'add' })}><Icon name="plus" />Add exercise</button>{!(allDone && w.entries.length) && <button type="button" className="quiet wide" onClick={() => (allDone ? finish() : open({ kind: 'finish' }))}>Finish workout</button>}</div>}

      {w.status === 'open' && <Dock dock={dock} rir={rir} mini={mini} setMini={setMini} unit={settings.unit} map={map} onLog={log} onFinish={allDone && w.entries.length ? finish : undefined}
        onClear={editSet?.s.status === 'done' ? () => { save((x) => reopenSet(x, editSet.e.id, editSet.s.id)); setEditing(null) } : undefined}
        voice={<Voice idle={!dock} workout={w} pickedId={pickedId} map={map} unit={settings.unit} speakReplies={settings.speak} onPick={(p) => { setPicked(p); setEditing(null); if (p) document.getElementById(`e-${p}`)?.scrollIntoView({ block: 'center' }) }} onFinish={() => (allDone ? finish() : open({ kind: 'finish' }))} />} />}

      {dialog?.kind === 'calendar' && <Sheet title={meso.name} onClose={close}><Calendar meso={meso} workouts={all} current={w.id} onOpen={(x) => { close(); setPicked(null); setEditing(null); go(`log-${x}`) }} />
        {meso.status === 'active' && <div className="stepper"><span>Length</span><IconButton icon="minus" label="One week less" onClick={() => setWeeks(meso, meso.weeks - 1)} /><b className="num">{meso.weeks} weeks</b><IconButton icon="plus" label="One week more" onClick={() => setWeeks(meso, meso.weeks + 1)} /></div>}<p className="hint">Each workout opens once the same day of the week before is finished.</p></Sheet>}
      {dialog?.kind === 'menu' && <Menu title={`Week ${w.week}, ${DAYS[day?.weekday ?? 1]}`} onClose={close} items={[
        { label: 'Workout note', onClick: () => open({ kind: 'note' }) }, w.status === 'open' && { label: 'Reorder exercises', onClick: () => open({ kind: 'reorder' }) },
        { label: 'Rename workout', onClick: () => open({ kind: 'rename' }) },
        { label: w.bodyweight ? `Bodyweight: ${fmt(w.bodyweight)} ${settings.unit}` : 'Log bodyweight', onClick: () => open({ kind: 'bodyweight' }) },
        w.status === 'open' && { label: 'Skip workout', onClick: () => open({ kind: 'skip' }) },
        { label: 'Meso summary', onClick: () => go(`meso-${meso.id}`) }, meso.status === 'active' && { label: 'Muscle priorities', onClick: () => open({ kind: 'priorities' }) },
        meso.status === 'active' && { label: 'End meso', danger: true, onClick: () => open({ kind: 'end' }) }]} />}
      {dialog?.kind === 'note' && <TextSheet title="Workout note" label="Note" multiline value={w.note ?? ''} onClose={close} onSave={(note) => save((x) => ({ ...x, note: note || undefined }))} />}
      {dialog?.kind === 'rename' && <TextSheet title="Rename workout" label="Name" value={w.name} onClose={close} onSave={(name) => name && save((x) => ({ ...x, name }))} />}
      {dialog?.kind === 'bodyweight' && <TextSheet title="Bodyweight" label={`Weight (${settings.unit})`} value={w.bodyweight ? String(w.bodyweight) : ''} onClose={close} onSave={(v) => save((x) => ({ ...x, bodyweight: parseFloat(v) > 0 ? parseFloat(v) : undefined }))} />}
      {dialog?.kind === 'priorities' && <PrioritySheet meso={meso} map={map} onClose={close} />}
      {dialog?.kind === 'reorder' && <Sheet title="Reorder exercises" onClose={close}><SortList items={w.entries} name={(e) => exerciseIn(map, e.exerciseId).name} onMove={(a, b) => save((x) => ({ ...x, entries: moved(x.entries, a, b) }))}>{(e) => <span className="row"><span><b>{exerciseIn(map, e.exerciseId).name}</b></span></span>}</SortList></Sheet>}
      {dialog?.kind === 'add' && <ExercisePicker title="Add exercises" many onClose={close} onDone={(ids) => addEntries(w.id, ids)} />}
      {dialog?.kind === 'skip' && <Confirm title="Skip this workout?" body="It counts as skipped and the meso moves on. You can reopen it later." action="Skip workout" onClose={close} onYes={async () => { const over = await closeWorkout(w.id, 'skipped'); go(over ? `meso-${meso.id}` : 'workout') }} />}
      {dialog?.kind === 'end' && <Confirm title="End this meso?" body="It moves to your completed mesos with everything logged so far." action="End meso" onClose={close} onYes={async () => { await endMeso(meso.id); go(`meso-${meso.id}`) }} />}
      {dialog?.kind === 'finish' && <Confirm title="Finish with sets left?" body={`${totalSets - doneSets - w.entries.reduce((n, e) => n + e.sets.filter((s) => s.status === 'skipped').length, 0)} sets aren't logged. They'll be marked as skipped.`} action="Finish workout" onClose={close} onYes={finish} />}
      {dialog && 'entry' in dialog && <EntryDialogs w={w} kind={dialog.kind} entry={w.entries.find((e) => e.id === dialog.entry.id) ?? dialog.entry} map={map} close={close} open={(kind) => open({ kind, entry: dialog.entry })} todayOnly={todayOnly} setTodayOnly={setTodayOnly} />}
    </main>
  )
}

function EntryDialogs({ w, kind, entry, map, close, open, todayOnly, setTodayOnly }: { w: Workout; kind: 'entry' | 'entry-note' | 'answers' | 'type' | 'history' | 'swap' | 'remove'; entry: Entry; map: ExerciseMap; close(): void; open(k: 'entry-note' | 'answers' | 'type' | 'history' | 'swap' | 'remove'): void; todayOnly: boolean; setTodayOnly(v: boolean): void }) {
  const ex = exerciseIn(map, entry.exerciseId)
  const save = (fn: (x: Workout) => Workout) => updateWorkout(w.id, fn)
  const live = w.status === 'open'
  const last = entry.sets.at(-1)
  const next = nextSet(entry)
  if (kind === 'entry') return <Menu title={ex.name} onClose={close} items={[
    { label: 'Add a note', onClick: () => open('entry-note') }, { label: 'History', onClick: () => open('history') },
    Object.values(entry.feedback).some((v) => v !== undefined) && { label: 'Edit your answers', onClick: () => open('answers') },
    live && { label: 'Add a set', onClick: () => save((x) => addSet(x, entry.id)) },
    live && last?.status === 'todo' && entry.sets.length > 1 && { label: 'Remove a set', onClick: () => save((x) => removeSet(x, entry.id, last.id)) },
    live && { label: 'Change set type', onClick: () => open('type') },
    live && next && { label: 'Skip next set', onClick: () => save((x) => skipSet(x, entry.id, next.id)) },
    live && next && { label: 'Skip the rest today', onClick: () => save((x) => setRemaining(x, entry.id, 0)) },
    live && !entry.sets.some((s) => s.status === 'done') && { label: 'Swap exercise', onClick: () => open('swap') },
    { label: 'Exercise details', onClick: () => go(`exercise-${ex.id}`) },
    live && { label: 'Remove exercise', danger: true, onClick: () => open('remove') }]} />
  // Next week is built from these, so a late change has to reach it too.
  if (kind === 'answers') return <AnswerSheet title={ex.name} answers={entry.feedback} onClose={close} onChange={async (t, v) => { await save((x) => answer(x, entry.id, { [t]: v }, (y) => exerciseIn(map, y).muscle === ex.muscle)); if (!live) await syncWorkouts(w.mesoId) }} />
  if (kind === 'history') return <Sheet title={ex.name} onClose={close}><History exerciseId={ex.id} /></Sheet>
  if (kind === 'type') return <Sheet title="Set type" onClose={close}><Choice label="Set type" options={Object.entries(SET_TYPE) as [SetType, string][]} value={entry.sets[1]?.type ?? 'straight'} onChange={(t) => save((x) => setTypeFor(entry.sets.length === 1 && t !== 'straight' ? addSet(x, entry.id) : x, entry.id, t))} /><p className="hint">The first set stays a normal set. The rest follow it.</p></Sheet>
  if (kind === 'remove') return <Confirm title={`Remove ${ex.name}?`} body="It leaves this workout and the weeks after it. To miss it just once, use Skip the rest today." action="Remove" onClose={close} onYes={() => save((x) => ({ ...x, entries: x.entries.filter((e) => e.id !== entry.id) }))} />
  if (kind === 'swap') return <ExercisePicker title={`Swap ${ex.name}`} start={ex.muscle} onClose={close} onDone={([x]) => { if (x) swapEntry(w.id, entry.id, x, todayOnly) }} extra={<label className="check"><input type="checkbox" checked={todayOnly} onChange={(e) => setTodayOnly(e.target.checked)} />Just today</label>} />
  return <NoteSheet ex={ex} entry={entry} onClose={close} save={save} />
}

function NoteSheet({ ex, entry, onClose, save }: { ex: Exercise; entry: Entry; onClose(): void; save(fn: (w: Workout) => Workout): void }) {
  const [pin, setPin] = useState(!entry.note && !!ex.note)
  const [text, setText] = useState((pin ? ex.note : entry.note) ?? '')
  const saved = (pin ? ex.note : entry.note) ?? ''
  const toggle = (next: boolean) => {
    setPin(next)
    // Keep what was typed. Otherwise show the note that is already there.
    if (text === saved) setText((next ? ex.note : entry.note) || (next ? text : ''))
    else if (next && ex.note) setText(`${ex.note}\n${text}`)
  }
  const done = () => {
    const note = text.trim() || undefined
    if (pin) saveExercise({ ...ex, note })
    else save((w) => mapEntry(w, entry.id, (e) => ({ ...e, note })))
    onClose()
  }
  return (
    <Sheet title={ex.name} onClose={onClose} footer={<><button type="button" className="quiet" onClick={onClose}>Cancel</button><button type="button" className="main" onClick={done}>Save</button></>}>
      <label className="field">{pin ? 'Pinned note, shows every time' : 'Note for today'}<textarea id="entry-note" autoFocus rows={4} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={pin} onChange={(e) => toggle(e.target.checked)} />Pin to this exercise</label>
    </Sheet>
  )
}

/** The set being done now, in thumb reach. It folds down to one row for looking through the list. */
function Dock({ dock, rir, mini, setMini, unit, map, onLog, onFinish, onClear, voice }: { dock?: { e: Entry; s: SetRow }; rir: number | null; mini: boolean; setMini(v: boolean): void; unit: 'lb' | 'kg'; map: ExerciseMap; onLog(e: Entry, s: SetRow, weight: number | null, reps: number): void; /** Set once every set is done. */ onFinish?: () => void; onClear?: () => void; voice: React.ReactNode }) {
  const s = dock?.s
  const start = (v: number | null | undefined) => (v == null ? '' : String(v))
  const [weight, setWeight] = useState('')
  const [reps, setReps] = useState('')
  const [adding, setAdding] = useState(false)
  const [loaded, setLoaded] = useState<Loaded>()
  const grab = useRef<number | null>(null)
  // Refill the fields when the set changes. Not a `key`, because that would also restart the voice panel.
  const stamp = s && `${s.id} ${s.status} ${shownWeight(s)} ${shownReps(s)}`
  const [filled, setFilled] = useState<string>()
  if (stamp !== filled) { setFilled(stamp); setWeight(start(s && shownWeight(s))); setReps(start(s && shownReps(s))) }
  // Voice stays at the same place in the tree in both layouts, so it keeps listening when the set changes.
  if (!dock || !s) return (
    <aside className="dock mini" aria-label="Workout actions"><p className="doing">{onFinish && <span className="alldone"><Icon name="check" /></span>}<b>{onFinish ? 'All sets done' : 'No exercises yet'}</b></p>{null}{null}
      <div className="go">{voice}{onFinish && <button type="button" className="main wide" onClick={onFinish}>Finish workout</button>}</div></aside>
  )
  const ex = exerciseIn(map, dock.e.exerciseId)
  const body = ex.equipment === 'bodyweight'
  const num = (v: string) => { const n = parseFloat(v.replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null }
  const w = num(weight), r = num(reps)
  const ready = r !== null && (body || w !== null)
  const bump = (v: string, by: number, set: (v: string) => void) => set(String(Math.max(0, Math.round(((num(v) ?? 0) + by) * 100) / 100)))
  const step = incrementFor(ex, unit)
  const Field = (label: string, value: string, set: (v: string) => void, by: number, id: string) => (
    <div className="dial"><button type="button" aria-label={`Less ${label}`} onClick={() => bump(value, -by, set)}><Icon name="minus" /></button>
      <label><input id={id} inputMode="decimal" autoComplete="off" value={value} placeholder="–" onFocus={(e) => e.target.select()} onChange={(e) => set(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && ready) log() }} /><span>{label}</span></label>
      <button type="button" aria-label={`More ${label}`} onClick={() => bump(value, by, set)}><Icon name="plus" /></button></div>
  )
  const log = () => onLog(dock.e, s, body ? null : w, Math.round(r!))
  const place = `Set ${dock.e.sets.findIndex((x) => x.id === s.id) + 1} of ${dock.e.sets.length}`
  const numbers = `${body ? '' : `${weight || '–'} × `}${reps || '–'}`
  return (
    <aside className={mini ? 'dock mini' : 'dock'} aria-label="Current set">
      <div className="doing"><button type="button" className="fold" aria-expanded={!mini} aria-label={`${ex.name}, ${place}. ${mini ? 'Open logging' : 'Minimize logging'}`}
        onPointerDown={(e) => { grab.current = e.clientY }} onPointerUp={(e) => { const d = e.clientY - (grab.current ?? e.clientY); if (d > 24) setMini(true); else if (d < -24) setMini(false) }}
        onClick={(e) => { if (e.detail === 0 || Math.abs(e.clientY - (grab.current ?? e.clientY)) <= 24) setMini(!mini) }}>
        <Icon name={mini ? 'up' : 'down'} /><span><b>{ex.name}</b><small>{mini ? <>{place}, <b className="num">{numbers}</b></> : s.status === 'done' ? `${place}, already logged` : `${place}, ${rir === null ? 'keep it easy' : `stop with ${rir} left`}`}</small></span></button>
</div>
      {adding && <PlateSheet ex={ex} unit={unit} now={w} loaded={loaded} onUse={(l) => { setLoaded(l); setWeight(String(l.total)) }} onClose={() => setAdding(false)} />}
      <div className="dials" hidden={mini}>{!body && Field(ex.equipment === 'assisted' ? `${unit} assist` : ex.equipment === 'weighted' ? `${unit} added` : unit, weight, setWeight, step, 'dock-weight')}{Field('reps', reps, setReps, 1, 'dock-reps')}
        {!body && takesPlates(ex) && <button type="button" className="platebtn" onClick={() => setAdding(true)}><Icon name="plates" />Plates</button>}</div>
      <div className="go">{voice}{mini ? null : onClear ? <button type="button" className="quiet" onClick={onClear}>Unlog</button> : null}
        <button type="button" className="main wide" disabled={!ready} onClick={log}>{mini ? 'Log' : s.status === 'done' ? 'Update set' : 'Log set'}</button></div>
    </aside>
  )
}

function Voice({ idle, workout, pickedId, map, unit, speakReplies, onPick, onFinish }: { /** Nothing left to log: no mic, but the last reply stays until it is closed. */ idle: boolean; workout: Workout; pickedId: string | null; map: ExerciseMap; unit: 'lb' | 'kg'; speakReplies: boolean; onPick(id: string | null): void; onFinish(): void }) {
  const [shown, setShown] = useState(false)
  const [hearing, setHearing] = useState(false)
  const [heard, setHeard] = useState('')
  const [reply, setReply] = useState('')
  const [typed, setTyped] = useState('')
  const session = useRef<{ stop(): void; cancel(): void } | null>(null)
  const picked = useRef(pickedId); picked.current = pickedId
  useEffect(() => () => session.current?.cancel(), [])

  const run = async (text: string) => {
    setHeard(text)
    let r: VoiceResult | undefined
    await updateWorkout(workout.id, (w) => {
      if (w.status !== 'open') return w
      const names = w.entries.map((e) => exerciseIn(map, e.exerciseId).name)
      r = applyIntents(w, picked.current, parse(text, { exerciseNames: names, unit }), (id) => exerciseIn(map, id), unit)
      return r.workout
    })
    if (!r) return
    for (const p of r.pins) { const ex = exerciseIn(map, p.exerciseId); await saveExercise({ ...ex, note: ex.note ? `${ex.note}\n${p.text}` : p.text }) }
    onPick(r.pickedId)
    setReply(r.reply)
    if (speakReplies && r.reply) speak(r.reply)
    if (r.finish) { setShown(false); onFinish() }
  }
  const start = () => {
    setShown(true); setHeard(''); setReply('')
    if (!speechSupported()) { setReply('Voice needs Chrome. You can type here, or use the mic on your keyboard.'); return }
    window.speechSynthesis?.cancel()
    setHearing(true)
    session.current = listen({
      onPartial: setHeard, onFinal: run,
      onEnd: (why) => {
        setHearing(false)
        if (why === 'no-speech') setReply("I didn't hear anything. Tap the mic to try again.")
        if (why === 'not-allowed') setReply('The microphone is blocked. Allow it in your browser settings, or type here.')
        if (why === 'network') setReply('Voice needs signal. Type here, or use the mic on your keyboard.')
        if (why === 'error') setReply('Voice stopped working. Tap the mic to try again.')
      },
    })
  }
  return (
    <>
      {(!idle || hearing) && <button type="button" className={`mic ${hearing ? 'live' : ''}`} aria-label={hearing ? 'Stop listening' : 'Talk to log'} onClick={() => (hearing ? session.current?.stop() : start())}><Icon name="mic" /></button>}
      {shown && <div className="talk">
        <IconButton icon="x" label="Close voice" onClick={() => { session.current?.cancel(); setHearing(false); setShown(false) }} />
        <p className="heard">{heard || (hearing ? 'Listening' : '')}</p>
        <p className="reply" role="status">{reply || (hearing ? 'Try "130 for 8" or "what\'s next?"' : '')}</p>
        <form onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { session.current?.cancel(); setHearing(false); run(typed.trim()); setTyped('') } }}><input id="voice-text" aria-label="Type instead" placeholder="Or type it" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} /></form>
      </div>}
    </>
  )
}
