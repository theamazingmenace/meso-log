import type { SetType } from '../domain/types'

type Unit = 'lb' | 'kg'

export interface DescribeInput {
  name: string
  setsLeft: number
  lastWeight?: number | null
  lastReps?: number | null
  targetWeight?: number | null
  targetReps?: number | null
  setType: SetType
  unit: Unit
}

export interface ConfirmInput {
  weight: number | null
  reps: number | null
  setsLeft: number
  nextExercise?: string | null
  unit: Unit
}

const WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']
/** Named after people and places, so they keep their capital. */
const PROPER = new Set(['Arnold', 'Bayesian', 'Bulgarian', 'Copenhagen', 'Cuban', 'Hatfield', 'Jefferson', 'Kroc', 'Larsen', 'Meadows', 'Nordic', 'Pallof', 'Pendlay', 'Romanian', 'Russian', 'Scott', 'Smith', 'Spoto', 'Swiss', 'Turkish', 'Viking', 'Yates', 'Zercher', 'Zottman'])

const num = (n: number) => String(Math.round(n * 100) / 100)
const plural = (n: number, word: string) => `${num(n)} ${word}${n === 1 ? '' : 's'}`
const load = (n: number, unit: Unit) => plural(n, unit === 'lb' ? 'pound' : 'kilo')

/** "Prone Row" reads as "prone row" inside a sentence. "RDL" and "Romanian" stay as they are. */
const inSentence = (name: string) => name.trim().replace(/[A-Za-z]+/g, (w) => (/^[A-Z][a-z]+$/.test(w) && !PROPER.has(w) ? w.toLowerCase() : w))
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function describeExercise({ name, setsLeft, lastWeight, lastReps, targetWeight, targetReps, setType, unit }: DescribeInput): string {
  const parts = [`${capital(inSentence(name))}.`]
  parts.push(setsLeft > 0 ? `You need to do ${plural(setsLeft, 'set')}.` : 'All sets done.')

  if (lastWeight != null) parts.push(`Your last weight was ${load(lastWeight, unit)}${lastReps != null ? ` for ${num(lastReps)}` : ''}.`)
  else if (lastReps != null) parts.push(`Last time you did ${plural(lastReps, 'rep')}.`)

  const changed = (targetWeight ?? null) !== (lastWeight ?? null) || (targetReps ?? null) !== (lastReps ?? null)
  if (setsLeft > 0 && changed) {
    if (targetWeight != null) parts.push(`Today is set at ${load(targetWeight, unit)}${targetReps != null ? ` for ${num(targetReps)}` : ''}.`)
    else if (targetReps != null) parts.push(`Today is set at ${plural(targetReps, 'rep')}.`)
  }

  if (setsLeft > 0 && setType === 'myorep-match') parts.push("You're set up for myorep match.")
  if (setsLeft > 0 && setType === 'myorep') parts.push("You're set up for myoreps.")
  return parts.join(' ')
}

export function confirmLog({ weight, reps, setsLeft, nextExercise, unit }: ConfirmInput): string {
  const what = weight == null
    ? (reps == null ? 'that set' : plural(reps, 'rep'))
    : (reps == null ? load(weight, unit) : `${num(weight)} for ${num(reps)}`)
  const logged = `Okay, logged ${what}.`
  if (setsLeft > 0) return `${logged} ${WORDS[setsLeft] ?? num(setsLeft)} more set${setsLeft === 1 ? '' : 's'}.`
  return nextExercise ? `${logged} Next is ${inSentence(nextExercise)}.` : `${logged} That was the last set.`
}

export function notUnderstood(): string {
  return "Sorry, I didn't catch that. Say the weight and reps, like 130 for 8, or type it."
}
