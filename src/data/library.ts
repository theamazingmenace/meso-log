import type { Exercise, Muscle } from '../domain/types'
import data from './library.json'

/** `lifts` are pieces of exercise names the video is about. Empty means it covers the muscle in general. */
export interface Video { id: string; title: string; by: string; minutes: number; muscles: Muscle[]; lifts: string[] }
/** The app's own summary of a paper's abstract. `trial` is a randomized controlled trial, `review` pools several studies. */
export interface Paper { pmid: string; title: string; finding: string; who: string; kind: 'trial' | 'review'; muscles: Muscle[]; journal: string; year: number }

export const LIBRARY_CHECKED = data.checked
export const VIDEOS = data.videos as Video[]
export const PAPERS = data.papers as Paper[]
/** One soft reminder after each workout. Claims come from the abstracts and nothing else. */
export const REMINDERS: { text: string; proof: string; pmid: string }[] = [
  { text: 'Have some water.', proof: 'Across 28 studies, being dehydrated cut strength by about 5% and muscle endurance by about 8%.', pmid: '26178327' },
  { text: 'Get a good night of sleep.', proof: 'In a small trial of 13 people, one night without sleep cut muscle building by 18%.', pmid: '33400856' },
  { text: 'Get your protein in today.', proof: 'Across 49 trials, extra protein added muscle and strength, up to a total of about 0.7 g per lb (1.6 g per kg) of bodyweight a day.', pmid: '28698222' },
  { text: 'Keep moving a little tomorrow.', proof: 'A review of 99 studies found easy movement and massage both reduced soreness after training.', pmid: '29755363' },
]
export const videoUrl = (v: Video) => `https://www.youtube.com/watch?v=${v.id}`
export const paperUrl = (p: Paper) => `https://pubmed.ncbi.nlm.nih.gov/${p.pmid}/`

const mix = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }
const isAbout = (v: Video, e: Exercise) => v.muscles.includes(e.muscle) && v.lifts.some((l) => e.name.toLowerCase().includes(l))

export interface Suggestion { video: Video; exercise: Exercise }
/**
 * Videos for one workout, best first: about a lift in it before the muscle in general, and new ones before watched ones.
 * One opened in the last 12 hours stays on top, so the card doesn't change under you. `seed` varies the order between workouts.
 */
export function suggestVideos(exercises: readonly Exercise[], watched: Readonly<Record<string, number>>, seed: string, now: number): Suggestion[] {
  const out: (Suggestion & { rank: number })[] = []
  for (const video of VIDEOS) {
    const lift = exercises.find((e) => isAbout(video, e))
    const exercise = lift ?? (video.lifts.length ? undefined : exercises.find((e) => video.muscles.includes(e.muscle)))
    if (!exercise) continue
    const seen = watched[video.id]
    out.push({ video, exercise, rank: seen && now - seen < 12 * 36e5 ? 0 : (seen ? 3 : 1) + (lift ? 0 : 1) })
  }
  return out.sort((a, b) => a.rank - b.rank || (a.rank === 0 ? (watched[b.video.id] ?? 0) - (watched[a.video.id] ?? 0) : a.rank > 2 ? (watched[a.video.id] ?? 0) - (watched[b.video.id] ?? 0) : mix(seed + a.video.id) - mix(seed + b.video.id)))
}
