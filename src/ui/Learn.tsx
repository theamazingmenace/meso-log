import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { MUSCLES, type Entry, type Muscle, type Workout } from '../domain/types'
import { mapEntry } from '../domain/session'
import { dayNumber, isLate, weekdayOf, type Slot } from '../domain/schedule'
import { db, exerciseIn, getSettings, type ExerciseMap } from '../data/db'
import { updateWorkout } from '../data/actions'
import { LIBRARY_CHECKED, PAPERS, VIDEOS, paperUrl, suggestVideos, videoUrl, type Video } from '../data/library'
import { DAYS, Icon, IconButton, cap, go, shortDate } from './common'

const useWatched = () => useLiveQuery(async () => (await getSettings()).watched ?? {}, [])
const markWatched = (id: string) => db.transaction('rw', db.settings, async () => { const s = await getSettings(); await db.settings.put({ ...s, watched: { ...s.watched, [id]: Date.now() } }) })

const VideoLink = ({ video, detail }: { video: Video; detail: string }) => (
  <a className="row video" href={videoUrl(video)} target="_blank" rel="noreferrer" onClick={() => markWatched(video.id)}>
    <span className="mark"><Icon name="play" /></span><span><b>{video.title}</b><small>{video.by}, {video.minutes} min</small><small>{detail}</small></span></a>
)

const when = (day: number, today: number) => (day === today ? 'today' : day === today + 1 ? 'tomorrow' : DAYS[weekdayOf(day)]!)

/** What today is. It folds down to one row once training starts, and opens again with a tap. */
export function TodayCard({ w, slots, map, started }: { w: Workout; slots: Slot[]; map: ExerciseMap; started: boolean }) {
  const watched = useWatched()
  const [skip, setSkip] = useState(0)
  const [chosen, setChosen] = useState<boolean | null>(null)
  const open = chosen ?? !started
  const [idea, setIdea] = useState('')
  const [saved, setSaved] = useState('')
  const i = slots.findIndex((s) => s.week === w.week && s.day === w.day)
  const slot = slots[i], next = slots.slice(i + 1).find((s) => !s.closed)
  if (!watched || !slot) return null
  const now = Date.now(), today = dayNumber(now)
  const exercises = w.entries.map((e) => exerciseIn(map, e.exerciseId))
  const picks = suggestVideos(exercises, watched, w.id, now)
  const pick = picks[skip % (picks.length || 1)]
  const sets = w.entries.reduce((n, e) => n + e.sets.length, 0)
  const muscles = [...new Set(exercises.map((e) => e.muscle))]
  const fresh = pick && now - (watched[pick.video.id] ?? 0) < 12 * 36e5
  const target: Entry | undefined = pick && w.entries.find((e) => e.exerciseId === pick.exercise.id)
  const save = async () => {
    const note = idea.trim()
    if (!note || !target || !pick) return
    await updateWorkout(w.id, (x) => mapEntry(x, target.id, (e) => ({ ...e, note: e.note ? `${e.note}\nTry: ${note}` : `Try: ${note}` })))
    setIdea(''); setSaved(pick.exercise.name)
  }
  return (
    <section className="today" aria-label="Today">
      <h2><button type="button" className="fold" aria-expanded={open} onClick={() => setChosen(!open)}><span>{slot.number} of {slots.length}</span>{!open && pick && <small>{pick.video.title}</small>}<Icon name={open ? 'up' : 'down'} /></button></h2>
      {open && <div className="todaybody">{isLate(slot) ? <p>Planned for {DAYS[weekdayOf(slot.planned)]}. It's still workout {slot.number}, so nothing is skipped.{next && ` Do it today and workout ${next.number} is ${when(next.date, today)}.`}</p>
        : slot.planned > today && <p>Planned for {when(slot.planned, today)}. You can start early.</p>}
      {exercises[0] && <p>{cap(muscles.join(', '))}. {sets} sets, starting with {exercises[0].name}.</p>}
      {pick && <>
        <VideoLink video={pick.video} detail={`For ${pick.exercise.name}`} />
        {fresh && !saved && <form onSubmit={(e) => { e.preventDefault(); save() }}><label className="field">What will you try today?<span className="inline"><input id="try-today" autoComplete="off" value={idea} onChange={(e) => setIdea(e.target.value)} /><button type="submit" className="main small" disabled={!idea.trim()}>Save</button></span></label></form>}
        {saved && <p role="status">Saved as a note on {saved}.</p>}
      </>}
      <div className="actions">{picks.length > 1 && <button type="button" className="quiet small" onClick={() => { setSkip(skip + 1); setSaved('') }}>Another video</button>}<button type="button" className="quiet small" onClick={() => go('learn')}>All videos and papers</button></div></div>}
    </section>
  )
}

export function LearnView() {
  const watched = useWatched()
  const [muscle, setMuscle] = useState<Muscle | null>(null)
  if (!watched) return null
  const videos = VIDEOS.filter((v) => !muscle || v.muscles.includes(muscle))
  const papers = PAPERS.filter((p) => !muscle || !p.muscles.length || p.muscles.includes(muscle))
  return (
    <main>
      <header className="top"><IconButton icon="back" label="Back" onClick={() => history.back()} /><h1>Videos and papers</h1></header>
      <div className="chips learnchips" role="group" aria-label="Muscle"><button type="button" aria-pressed={!muscle} onClick={() => setMuscle(null)}>All</button>
        {MUSCLES.map((m) => <button type="button" key={m} aria-pressed={m === muscle} onClick={() => setMuscle(m === muscle ? null : m)}>{cap(m)}</button>)}</div>
      <section><h2>Videos</h2><ul className="rows">{videos.map((v) => <li key={v.id}><VideoLink video={v} detail={`${cap(v.muscles.join(', '))}${watched[v.id] ? `. Opened ${shortDate(watched[v.id])}` : ''}`} /></li>)}</ul></section>
      <section><h2>Papers</h2><ul className="papers">{papers.map((p) => <li key={p.pmid}><h3>{p.title}</h3><p>{p.finding}</p>
        <small>{p.kind === 'trial' ? 'Randomized trial' : 'Review of studies'}, {p.who}. {p.journal}, {p.year}</small><a href={paperUrl(p)} target="_blank" rel="noreferrer">Read it on PubMed</a></li>)}</ul></section>
      <p className="hint pad">Links open YouTube and PubMed, so they need signal. Links last checked {shortDate(new Date(`${LIBRARY_CHECKED}T12:00`).getTime())}.</p>
    </main>
  )
}
