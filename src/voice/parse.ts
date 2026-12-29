/**
 * Turns a spoken sentence into workout log intents. Deterministic and local.
 *
 * 1. A note is cut off first, because it keeps the user's exact words.
 * 2. The rest is normalised: lower case, number words to digits, commas as separate tokens.
 * 3. A scanner walks the tokens, tries RULES in order at each one, and skips words it does not know.
 */

export type Intent =
  /** No weight: use the prefilled one. Neither weight nor reps ("same again"): repeat what is prefilled. */
  | { kind: 'log'; weight?: number; reps?: number; count?: number; rir?: number; /** The weight is plates only, so the bar still has to be added. */ perSide?: true }
  | { kind: 'bodyweight'; weight: number }
  | { kind: 'remaining'; sets: number }
  | { kind: 'ask'; what: 'first' | 'next' | 'current' | 'last-time' | 'left' | 'plan'; exercise?: string }
  | { kind: 'note'; text: string; pin: boolean }
  | { kind: 'goto'; exercise: string }
  | { kind: 'skip'; target: 'set' | 'exercise' }
  | { kind: 'undo' }
  | { kind: 'add-set' }
  | { kind: 'fix'; weight?: number; reps?: number }
  | { kind: 'finish' }

export interface ParseContext { exerciseNames: string[]; unit: 'lb' | 'kg' }

type Log = Extract<Intent, { kind: 'log' }>
type Unit = 'lb' | 'kg'

// ---------------------------------------------------------------- numbers

const UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
const TEENS = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

const WORD_VALUE = new Map<string, number>([
  ...UNITS.map((w, i) => [w, i] as const),
  ...TEENS.map((w, i) => [w, i + 10] as const),
  ...TENS.map((w, i) => [w, (i + 2) * 10] as const),
  ['fourty', 40],
])

function wordValue(token: string | undefined): number | undefined {
  if (!token) return undefined
  // "the fifties", "twenty fives": plates and dumbbells are often plural. "ones" is a pronoun.
  return WORD_VALUE.get(token)
    ?? (token === 'ones' ? undefined : WORD_VALUE.get(token.replace(/ies$/, 'y')) ?? WORD_VALUE.get(token.replace(/e?s$/, '')) ?? WORD_VALUE.get(token.replace(/s$/, '')))
}

/** 0 to 99 in words, starting at i. */
function belowHundred(t: string[], i: number): { value: number; next: number } | null {
  const a = wordValue(t[i])
  if (a === undefined) return null
  if (a >= 20) {
    const b = wordValue(t[i + 1])
    if (b !== undefined && b >= 1 && b <= 9) return { value: a + b, next: i + 2 }
  }
  return { value: a, next: i + 1 }
}

/** The number in "a hundred and two more sets" belongs to the sets, not to the hundred. */
const startsNewPhrase = (token: string | undefined) => /^(more|in|sets?|reps?|rir|left)$/.test(token ?? '')

function readNumber(t: string[], i: number): { value: number; next: number } | null {
  const first = t[i]!
  let value: number
  let next: number
  const hundredsFrom = (base: number, at: number) => {
    value = base * 100
    next = at
    const j = t[next] === 'and' ? next + 1 : next
    const rest = belowHundred(t, j)
    if (rest && rest.value > 0 && !(j > next && startsNewPhrase(t[rest.next]))) {
      value += rest.value
      next = rest.next
    }
  }
  if (/^\d+(\.\d+)?$/.test(first)) {
    value = Number(first)
    next = i + 1
    if (t[next] === 'hundred' && value < 10) hundredsFrom(value, next + 1)
  } else if (first === 'hundred' || (first === 'a' && t[i + 1] === 'hundred')) {
    value = 0
    next = i
    hundredsFrom(1, first === 'a' ? i + 2 : i + 1)
  } else {
    const head = belowHundred(t, i)
    if (!head) return null
    value = head.value
    next = head.next
    const single = value >= 1 && value <= 9
    if (single && t[next] === 'hundred') hundredsFrom(value, next + 1)
    else if (single && /^(oh|o|zero)$/.test(t[next] ?? '')) {
      const u = wordValue(t[next + 1])
      if (u !== undefined && u >= 1 && u <= 9) { value = value * 100 + u; next += 2 }
    } else if (single) {
      // Gym shorthand: "one thirty five" is 135, "two twenty five" is 225.
      const rest = belowHundred(t, next)
      if (rest && rest.value >= 10) { value = value * 100 + rest.value; next = rest.next }
    }
  }
  if (t[next] === 'point') {
    let digits = ''
    let j = next + 1
    for (; j < t.length; j++) {
      const d = /^\d+$/.test(t[j]!) ? t[j]! : wordValue(t[j])
      if (d === undefined || (typeof d === 'number' && d > 9)) break
      digits += d
    }
    if (digits) { value = Number(`${value}.${digits}`); next = j }
  } else if (t[next] === 'and' && t[next + 1] === 'a' && t[next + 2] === 'half') {
    value += 0.5
    next += 3
  } else if (t[next] === '1/2') {
    value += 0.5
    next += 1
  }
  return { value, next }
}

/** "this one", "that one": not the number 1, unless it goes on as in "make that one thirty". */
function isPronounOne(t: string[], i: number): boolean {
  if (t[i] !== 'one' || !/^(this|that|last|next|first|second|the|each|which|easy|hard|good|final)$/.test(t[i - 1] ?? '')) return false
  const v = wordValue(t[i + 1])
  return !((v !== undefined && v >= 10) || /^(hundred|oh|o|point|more|and|last)$/.test(t[i + 1] ?? ''))
}

// ---------------------------------------------------------------- normalise

const PLATE = '(?:[2-6](?:45|35|25)(?: (?:lb|kg))? plates?|(?:\\d+(?:\\.\\d+)?(?: x)? )?(?:(?:45|35|25|20|15|10|5|2\\.5|1\\.25)(?: (?:lb|kg))?(?: plates?)?|plates?))'
/** "2 45 lb plates and a 10 on each side". Said with a side, so "50 each side" for one dumbbell is left alone unless plates are named. */
const PLATE_LOAD = new RegExp(`\\b(?:a )?(${PLATE}(?:(?: ,)?(?: and| plus)?(?: a)? ${PLATE})*) (?:on |per |for )?(?:each|per|a|both|either) sides?\\b`, 'g')
const PER_SIDE = 'perside'

const addPlates = (unit: Unit) => (all: string, list: string): string => {
  let sum = 0, named = /plate/.test(list)
  for (const m of list.matchAll(new RegExp(PLATE, 'g'))) {
    const n = m[0].replace(/ (?:lb|kg|plates?|x)\b/g, '').split(' ').filter((x) => /^\d/.test(x)).map(Number)
    const plain = /^(\d+(?:\.\d+)? )?plates?$/.test(m[0])
    // "two 45s" is often written as 245.
    if (plain) sum += (n[0] ?? 1) * (unit === 'lb' ? 45 : 20)
    else if (n.length === 1 && n[0]! > 200) sum += Math.floor(n[0]! / 100) * (n[0]! % 100)
    else if (n.length === 2) { sum += n[0]! * n[1]!; named = true }
    else sum += n[0] ?? 0
  }
  return named && sum > 0 ? `${sum * 2} ${PER_SIDE}` : all
}

function normalize(text: string, unit: Unit = 'lb'): string {
  const s = text
    .toLowerCase()
    .replace(/[\u2018\u2019'`]/g, '')
    .replace(/\u00bd/g, ' 1/2')
    .replace(/[\u00d7*]/g, ' x ')
    .replace(/(\d),(\d{3})(?!\d)/g, '$1$2')
    .replace(/\b(\d):(\d\d)\b/g, '$1$2') // "one thirty" heard as a time
    .replace(/(\d)\s*x\s*(?=\d)/g, '$1 x ')
    .replace(/(\d)(lbs?|kgs?|kilos?|pounds?|reps?|sets?|rir)\b/g, '$1 $2')
    .replace(/(\d)s\b/g, '$1')
    .replace(/(\d)\.(?!\d)/g, '$1 , ')
    .replace(/[,;:!?\u2013\u2014]|(?<!\d)\.(?!\d)/g, ' , ')
    .replace(/[^a-z0-9./,]+/g, ' ')
    .trim()
  const t = s.split(' ').filter(Boolean)
  const out: string[] = []
  for (let i = 0; i < t.length;) {
    const n = isPronounOne(t, i) ? null : readNumber(t, i)
    if (n) { out.push(String(n.value)); i = n.next } else { out.push(t[i]!); i++ }
  }
  return out.join(' ')
    .replace(/\b(pounds?|lbs?)\b/g, 'lb')
    .replace(/\b(kilos?|kgs?|kilograms?)\b/g, 'kg')
    .replace(/\b(raps|wraps|repetitions)\b/g, 'reps')
    .replace(/\brep\b/g, 'reps')
    .replace(/\br i r\b/g, 'rir')
    .replace(/\br p e\b/g, 'rpe')
    .replace(/\b(for|x|by|got|did|hit|only|\d) ate\b/g, '$1 8')
    .replace(/\bate (?=reps)/g, '8 ')
    .replace(/\bfor (?:to|too)(?= reps| sets| ,|$)/g, 'for 2')
    .replace(/\bfor for(?= reps| sets| ,|$)/g, 'for 4')
    .replace(/\bbody weight\b/g, 'bodyweight')
    .replace(/\b(work outs?|workouts)\b/g, 'workout')
    .replace(/\b(what is|what are|whats are)\b/g, 'whats')
    .replace(/\bi am\b/g, 'im')
    .replace(/\bthat is\b/g, 'thats')
    .replace(/\b(gunna|going to(?= (?:do|get|finish|add|skip|hit|try|make)\b))/g, 'gonna')
    .replace(/\banother set\b/g, '1 more set')
    .replace(/\b(okay|ok|um+|uh+|yeah|yep|yup|alright|all right|just|please|hey|well|not bad|so)\b/g, '')
    .replace(/\b(like|about|around|maybe|roughly) (?=\d)/g, '')
    .replace(/\bset \d (?=\d)/g, '')
    .replace(PLATE_LOAD, addPlates(unit))
    .replace(new RegExp(`(?:with |at )?(?:the |a )?bar (?:and|plus|with) (?=\\d+(?:\\.\\d+)? ${PER_SIDE})`, 'g'), 'at ')
    .replace(/\bi was able to (?:do|get|hit)\b/g, 'i got')
    .replace(/\bput (\d+(?:\.\d+)?(?: lb| kg)?) on (?:and|,) /g, '$1 and ')
    .replace(/\b(?:the )?weight(?: was| is|,)? (\d+(?:\.\d+)?(?: lb| kg)?)(?: ,)?(?: and)?(?: the)? reps(?: was| were| is)? (\d+)/g, '$1 for $2')
    .replace(/(\d|lb|kg) (?:dumbbells?|dumbells?)\b/g, '$1')
    .replace(/(\d|lb|kg) (?:in |on |per )?(?:each )?(?:hand|side|arm)\b/g, '$1')
    .replace(/\bi actually (?=did|got|hit)/g, 'i ')
    .replace(/ +/g, ' ').trim()
    .replace(/(?:, ?)+/g, ', ').replace(/^, /, '').replace(/[ ,]+$/, '')
}

// ---------------------------------------------------------------- exercise names

const stem = (w: string) => (w.length > 3 ? w.replace(/(?<=ss|sh|ch|x)es$|(?<!s)s$/, '') : w)
const STOP = new Set(['the', 'my', 'a', 'to', 'exercise', 'exercises', 'some', 'now', ','])
const nameTokens = (s: string) => s.split(' ').filter((w) => w && !STOP.has(w)).map(stem)

function similarity(a: string, b: string): number {
  if (a === b) return 1
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)))
    }
    row = next
  }
  return 1 - row[b.length]! / Math.max(a.length, b.length)
}

const sameWord = (a: string, b: string) => a === b || (Math.min(a.length, b.length) > 3 && similarity(a, b) >= 0.75)

function scoreName(query: string[], name: string[]): number {
  if (!query.length || !name.length) return 0
  const joinedQ = query.join('')
  const joinedN = name.join('')
  const whole = joinedQ.length >= 5 ? similarity(joinedQ, joinedN) : 0
  const inName = query.filter((q) => name.some((n) => sameWord(q, n))).length / query.length
  const inQuery = name.filter((n) => query.some((q) => sameWord(q, n))).length / name.length
  return Math.max(whole >= 0.75 ? whole : 0, inName * 0.6 + inQuery * 0.4)
}

interface Name { original: string; normal: string; tokens: string[] }

/** Best match for the start of `phrase`. Null when nothing is close, or when two names fit about equally well ("press"). */
function matchName(phrase: string, names: Name[], threshold = 0.65): Name | null {
  const words = phrase.split(/ ,| but /)[0]!.trim().split(' ').slice(0, 9)
  const scored = names.map((name) => {
    let score = 0
    for (let n = 1; n <= words.length; n++) score = Math.max(score, scoreName(nameTokens(words.slice(0, n).join(' ')), name.tokens))
    return { name, score }
  }).sort((a, b) => b.score - a.score)
  const [best, second] = scored
  if (!best || best.score < threshold) return null
  return best.score < 0.99 && second && best.score - second.score < 0.1 ? null : best.name
}

// ---------------------------------------------------------------- notes

const NOTE = new RegExp(
  '(?<pin>\\b(?:always remember|(?:(?:add|make|take|leave|save|put) )?(?:a |an )?(?:pinned|permanent|standing) note|pin (?:a |this |the )?note|pin this)\\b|(?:^|[,.;!?]\\s*|\\b(?:and|then|but|also|please|okay|ok) )remember\\b)'
  + '|\\b(?:add|make|take|leave|write|put|save|write down|jot down)(?: (?:in|down))?(?: an?)?(?: quick| new)? note\\b'
  + '|(?<!\\b(?:on that|an?|the|my|that|this|to|your|any|no|last|side|of|i|quick|new|whats|what|add|make|take|leave|put) )\\bnote\\b',
  'i',
)

function splitNote(text: string): { before: string; note?: Extract<Intent, { kind: 'note' }> } {
  const m = NOTE.exec(text)
  if (!m) return { before: text }
  const rest = text.slice(m.index + m[0].length)
    .replace(/^\s*(?:to self|(?:to|on|for) (?:this|the|that) (?:exercise|one|lift))\b/i, '')
    .replace(/^[\s,:;.\-\u2013\u2014]*(?:(?:that|saying|says)\b[\s,:]*)?/i, '')
    .trim()
  const before = text.slice(0, m.index)
  return rest ? { before, note: { kind: 'note', text: rest, pin: m.groups?.pin !== undefined } } : { before }
}

// ---------------------------------------------------------------- rules

/** Words that turn "130 for 8" into a question, a plan or a memory instead of a set just done. */
const NOT_A_LOG = /\b(should|could|would|can i|cant|couldnt|didnt|dont|not|never|gonna|going for|will|ill|want|wanna|need|plan|planning|try|trying|aiming|goal|target|supposed|if|when|how|what|whats|why|did i|do i|was i|have|doing|last (?:time|week|month|session|workout|year)|next (?:time|week)|yesterday|tomorrow|used to|usually|paid|pay|cost|costs|bought|weigh|weighed|lost|gained|warm|warmed|warmup)\b/
const LOG_ORDER = /\b(log|record|enter|put (?:me )?down|track|mark)\b/
const NOT_AN_ORDER = /\b(dont|do not|didnt|not|never|if|when|until|should i|why|how|almost)\b/

const N = '(\\d+(?:\\.\\d+)?)(?![\\d.])'
const U = '(?: (lb|kg))?'
const WHEN = '(?: (?:this time|that time|today|on that one|on this one|on that|on this))?'
const SEP = '(?: ,)? (?:for|x|by|times|4(?= \\d))(?: a set of| only)?'
const GOT = '(?: ,)?(?: (?:and|but|for))?(?: i)?(?: only)? (?:got|hit|did|managed|made)(?: only)?'
const NOT_THINGS = '(?! (?:dollars?|bucks|minutes?|mins?|seconds?|secs?|hours?|people|kids|miles?|days?|weeks?|months?|years?|percent|am|pm|oclock|calories|grams|feet|inches|steps|more sets?|rir|in reserve|in the tank)\\b)'
const NOT_THEN = '(?! (?:last|next) (?:time|week|month|session|workout|year)\\b)(?! (?:yesterday|tomorrow)\\b)'
const REPS = '(?: (?:reps|sets|times)(?! (?:of|left|to go)\\b))?'
const TAIL = `${NOT_THINGS}${NOT_THEN}`
/** For bare numbers: what may follow without changing the meaning. */
const END = '(?=$| ,| (?:reps|and|but|then|that|this|again|easy|clean|solid|good|felt|only|whats|what|how|next|im|i|today|undo|scratch|skip|go|switch|finish|to failure)\\b| \\d+ (?:more|rir|in reserve|in the tank|reps in)\\b)'
/** A weight with its reps still to come: "did 130 and got 8". The rules for both numbers take these. */
const PAIR = `\\d+(?:\\.\\d+)?(?: (?:lb|kg))?${WHEN}(?:(?:${SEP}|${GOT}) \\d+|(?<= (?:\\d{3}|[3-9]\\d)(?:\\.\\d+)?(?: lb| kg)?) , \\d+(?: reps(?! (?:in|left)))?(?=$| ,| (?:and|but|then)\\b))`
const COUNT = '(?:(?: ,)?(?: (?:for|x|by|times))? (\\d) sets(?! (?:left|to go|of|remaining|more)\\b)| (?:x|by) (\\d)(?![\\d.])(?! (?:lb|kg)))?'

interface Scan {
  out: Intent[]
  names: Name[]
  unit: Unit
  /** Words since the last clause break or the last understood phrase. */
  before: string
  after: string
  canLog: boolean
  canOrder: boolean
  /** The plates on both sides, when the weight was said as plates. */
  perSide?: number
  /** Reps in reserve heard before the set itself. */
  rir?: number
}
/** Returns false to let later rules try the same position. A number is how much of the match to consume. */
type Rule = [pattern: string, run: (m: RegExpExecArray, s: Scan) => boolean | number | void]

const weightLike = (n: number) => n > 30 || !Number.isInteger(n) || n === 25 || n === 30

function toUnit(n: number, said: string | undefined, unit: Unit): number {
  if (!said || said === unit) return n
  const converted = said === 'kg' ? n * 2.20462 : n / 2.20462
  return Math.round(converted * 2) / 2
}

function pushLog(s: Scan, w: string | undefined, u: string | undefined, r: string | undefined, count?: string): boolean {
  if (!s.canLog) return false
  let weight = w === undefined ? undefined : Number(w)
  let reps = r === undefined ? undefined : Number(r)
  if (weight !== undefined && reps !== undefined && !u && weight <= 30 && reps >= 40) [weight, reps] = [reps, weight]
  if (reps !== undefined) reps = Math.floor(reps)
  if ((reps ?? 0) > 100 || (weight ?? 0) > 2000) return false
  const log: Log = { kind: 'log', ...(s.perSide !== undefined && weight === s.perSide ? { perSide: true as const } : {}) }
  if (weight !== undefined) log.weight = toUnit(weight, u, s.unit)
  if (reps !== undefined) log.reps = reps
  if (count && Number(count) > 1) log.count = Number(count)
  if (s.rir !== undefined) { log.rir = s.rir; delete s.rir }
  s.out.push(log)
  return true
}

function pushFix(s: Scan, w: string | undefined, u: string | undefined, r: string | undefined): boolean {
  if (!s.canOrder) return false
  const fix: Extract<Intent, { kind: 'fix' }> = { kind: 'fix' }
  if (w !== undefined) fix.weight = toUnit(Number(w), u, s.unit)
  if (r !== undefined) fix.reps = Math.floor(Number(r))
  s.out.push(fix)
  return true
}

function order(s: Scan, ...intents: Intent[]): boolean {
  if (!s.canOrder) return false
  s.out.push(...intents)
  return true
}

function setRir(s: Scan, value: number): void {
  const last = s.out[s.out.length - 1]
  if (last?.kind === 'log') last.rir = value
  else s.rir = value
}

const ask = (what: Extract<Intent, { kind: 'ask' }>['what']) => (m: RegExpExecArray, s: Scan) => {
  const intent: Intent = { kind: 'ask', what }
  if (what === 'last-time' || what === 'left') {
    const clause = (m[0] + s.after).split(' ,')[0]!
    const named = s.names.find((n) => ` ${clause} `.includes(` ${n.normal} `))
    const on = /\b(?:on|for|with)(?: the| my)? (.+)/.exec(clause)
    const hit = named ?? (on ? matchName(on[1]!, s.names) : null)
    if (hit) intent.exercise = hit.original
  }
  s.out.push(intent)
}

const FIX_LEAD = '(?:no|nope|actually|sorry|oops|correction|i meant?|scratch that|undo that)'
const FIX_START = `(?:${FIX_LEAD}(?: ,)? )+(?:(?:i|it|that|thats)(?: ,)? )?(?:only )?(?:(?:was|did|got|hit|meant|shouldve been|should be|should have been|make (?:it|that)|change (?:it|that) to) )?(?:only )?`
const FIX_VERB = '(?:make (?:it|that)|change (?:it|that)(?: to)?|(?:it|that) (?:shouldve been|should be|should have been)) '
const FIX = `(?:${FIX_START}|${FIX_VERB})`
const POSS = '(?:(?:the|my|this|that|todays) )?'
const SESSION = '(?:workout|session|training)'

const RULES: Rule[] = [
  // Questions
  [`(?:whats|what) (?:${POSS}(?:plan|schedule|${SESSION})|(?:on )?(?:for |the menu |the plan |the schedule )*today)\\b`, ask('plan')],
  ['what (?:am i|are we|do i|do we)(?: gonna)? (?:doing|do|have|training|hitting|got)(?: to do)? today\\b', ask('plan')],
  [`(?:read|tell|give|show) me ${POSS}(?:plan|${SESSION})\\b`, ask('plan')],
  [`whats ${POSS}(?:very )?first\\b(?: (?:exercise|thing|up|lift|movement|one))?`, ask('first')],
  ['what (?:do|am|should) i (?:start|starting|begin|do first)(?: with)?\\b', ask('first')],
  ['first (?:exercise|lift|movement)$', ask('first')],
  [`(?:whats|what|whos) (?:up |comes |coming up |${POSS})?(?:next|coming up)\\b(?: (?:exercise|up|lift|movement|one))?`, ask('next')],
  ['what (?:do i|should i|am i|are we)(?: do| doing| have)? next\\b', ask('next')],
  ['whats (?:after|coming after)\\b', ask('next')],
  [`(?:(?:go|move|on) (?:on )?to (?:the )?)?next (?:exercise|lift|movement)\\b`, (m, s) => (/^next/.test(m[0]) && s.before.trim() ? false : ask('next')(m, s))],
  ['(?:next up|up next|next)$', ask('next')],
  ['how many(?: more)? (?:sets|exercises|more|left|do i have|are left)\\b', ask('left')],
  ['(?:whats left|what do i have left|sets left|am i done|do i have (?:any )?(?:more )?sets|was that my last set)\\b', ask('left')],
  ['(?:what|how much|how many reps)(?: weight| reps)? did i (?:do|get|lift|use|hit|have)\\b(?: .*?\\blast (?:time|week|session|workout)\\b)?', ask('last-time')],
  ['what did i .*?last (?:time|week|session|workout)\\b', ask('last-time')],
  [`(?:whats|what was|what were|how was) ${POSS}(?:last|previous)\\b(?: (?:weight|time|set|sets|reps|week|session|numbers|workout))?`, ask('last-time')],
  ['(?:last time|last weight)$', (m, s) => (s.before.trim() ? false : ask('last-time')(m, s))],
  ['what (?:am i|are we) (?:doing|on|at|supposed to do|lifting)\\b', ask('current')],
  ['(?:what|which) (?:exercise|set|weight|lift)(?: (?:am i|is this|should i|do i)\\b)', ask('current')],
  [`whats ${POSS}(?:current|this|target|weight|reps)\\b(?: (?:exercise|set|weight|reps|lift|target))?`, ask('current')],
  ['(?:where am i|how much weight|what should i do)\\b', ask('current')],

  // Finish
  [`(?:finish|end|complete|close|wrap)(?: up| out)? ${POSS}${SESSION}\\b`, (_, s) => order(s, { kind: 'finish' })],
  [`(?:im )?(?:all )?(?:done|finished)(?: with)? (?:${POSS}${SESSION}|for (?:today|the day)|today)\\b`, (_, s) => order(s, { kind: 'finish' })],
  [`${SESSION} (?:is )?(?:done|complete|completed|over|finished)\\b`, (_, s) => order(s, { kind: 'finish' })],
  ['(?:thats a wrap|(?:call|calling) it a day|thats (?:it|all) for (?:today|the day))\\b', (_, s) => order(s, { kind: 'finish' })],

  // Corrections. These come before undo, so "scratch that, make it 9" keeps the set.
  [`${FIX}${N}${U}${SEP} ${N}${REPS}${TAIL}`, (m, s) => (/^(?:scratch|undo)/.test(m[0]) && !/make|change/.test(m[0]) ? false : pushFix(s, m[1], m[2], m[3]))],
  [`(?:${FIX_LEAD}(?: ,)? )*(?:make|change|fix|set)(?: it| that)?(?: the| my)? (?:weight|(reps))(?: to)? ${N}${U}`, (m, s) => (m[1] ? pushFix(s, undefined, undefined, m[2]) : pushFix(s, m[2], m[3], undefined))],
  [`${FIX}${N} reps(?! (?:left|in)\\b)`, (m, s) => pushFix(s, undefined, undefined, m[1])],
  [`${FIX}${N} (lb|kg)`, (m, s) => pushFix(s, m[1], m[2], undefined)],
  [`${FIX}${N}(?=$| ,| (?:not|instead|and|but|then|i|whats|im)\\b)`, (m, s) => (weightLike(Number(m[1])) ? pushFix(s, m[1], undefined, undefined) : pushFix(s, undefined, undefined, m[1]))],

  // Orders
  ['(?:undo|scratch|delete|remove|erase|take back|cancel)(?: (?:that|this|it|the|my|last|set|one|log|entry))*(?= |$)', (_, s) => (/^ \w/.test(s.after) && !/^ (?:and|i|but|then|\d)/.test(s.after) ? false : order(s, { kind: 'undo' }))],
  ['take (?:that|it)(?: one)? back\\b', (_, s) => order(s, { kind: 'undo' })],
  ['(?:add|throw in|tack on)(?: on)?(?: an?)?(?: (\\d))?(?: more| extra| additional)? sets?\\b', (m, s) => order(s, ...Array.from({ length: Math.max(1, Number(m[1] ?? 1)) }, () => ({ kind: 'add-set' as const })))],
  ['(?:go|move|jump|skip|switch|head|change|take me|swap|moving|switching|going)(?: me)?(?: back| over| ahead| on)? to (.+)', (m, s) => {
    const hit = matchName(m[1]!, s.names)
    return hit && s.canOrder ? (s.out.push({ kind: 'goto', exercise: hit.original }), consumed(m, hit)) : false
  }],
  ['(?:start|starting|open|lets do|lets go with|im on|onto|on to) (?!\\d)(.+)', (m, s) => {
    const hit = matchName(m[1]!, s.names, 0.8)
    return hit && s.canOrder ? (s.out.push({ kind: 'goto', exercise: hit.original }), consumed(m, hit)) : false
  }],
  ['(?:skip|skipping) (?:the |my |this |that |next |last )*(?:exercise|movement|lift|rest(?: of (?:it|this|the|them|these|my|sets|exercise))*)\\b(?: sets)?', (_, s) => order(s, { kind: 'skip', target: 'exercise' })],
  ['(?:skip|skipping|pass on)(?: (?:the|my|this|that|next|last|a|1))* sets?\\b', (_, s) => order(s, { kind: 'skip', target: 'set' })],
  ['(?:skip|skipping) (?!\\d)(.+)', (m, s) => {
    const hit = matchName(m[1]!, s.names, 0.8)
    if (!hit || !s.canOrder) return false
    s.out.push({ kind: 'goto', exercise: hit.original }, { kind: 'skip', target: 'exercise' })
    return consumed(m, hit)
  }],
  ['skip(?: (?:it|this|that)(?: one)?)?(?=$| ,| and\\b)', (_, s) => order(s, { kind: 'skip', target: 'set' })],

  // Reps in reserve. Only ever attached to a set.
  [`(?:with |at |had |left )?${N}(?: more)?(?: reps)? (?:rir|in reserve|in the tank|in me)\\b`, (m, s) => setRir(s, Number(m[1]))],
  [`${N} reps left\\b`, (m, s) => setRir(s, Number(m[1]))],
  [`rir(?: of| was)? ${N}`, (m, s) => setRir(s, Number(m[1]))],
  [`(?:at )?(?:an )?rpe(?: of| was)? ${N}`, (m, s) => { if (Number(m[1]) <= 10) setRir(s, 10 - Number(m[1])) }],
  ['(?:to|till|until|hit) failure\\b', (_, s) => setRir(s, 0)],

  // How many sets are left
  ['(?:did|got) 1 more set of (\\d+)(?: reps)?(?: (?:at|with) (\\d+(?:\\.\\d+)?)(?: (lb|kg))?)?(?![\\d.])', (m, s) => pushLog(s, m[2], m[3], m[1])],
  ['did (\\d) more sets?\\b', () => true],
  ['(\\d) more(?: sets?\\b(?: of \\d+(?: reps)?)?|(?=$| ,| (?:after|to go|and|but|then|left|on this)\\b))(?: left| to go)?', (m, s) => order(s, { kind: 'remaining', sets: Number(m[1]) })],
  ['(\\d) sets?(?: of \\d+(?: reps)?)? (?:left|to go|remaining)\\b', (m, s) => order(s, { kind: 'remaining', sets: Number(m[1]) })],
  ['(?:only|got|have) (\\d) (?:left|to go)(?=$| ,| and\\b)', (m, s) => order(s, { kind: 'remaining', sets: Number(m[1]) })],
  ['(?:no more|not (?:doing|gonna do) any ?more) sets?\\b', (_, s) => { s.out.push({ kind: 'remaining', sets: 0 }) }],
  ['(?:that was|thats|that is|that were)(?: (?:it|all) for (?:this|that|the) (?:exercise|one|lift)| (?:my |the )?(?:last|final) (?:set|one|1))\\b', (_, s) => order(s, { kind: 'remaining', sets: 0 })],
  ['(?:done|finished) with (?:this|that|the) (?:exercise|one|lift|movement)\\b', (_, s) => order(s, { kind: 'remaining', sets: 0 })],
  ['(?:this is|this ones|this will be|making this)(?: gonna be)? (?:my |the )?(?:last|final) (?:set|one|1)\\b', (_, s) => order(s, { kind: 'remaining', sets: 1 })],
  ['1 (?:last|final) set\\b', (_, s) => order(s, { kind: 'remaining', sets: 1 })],

  // Several sets at once: these really are sets
  [`${N}${U}${WHEN}(?: ,)?(?: (?:for|x))? (\\d) sets of ${N}(?: reps)?${TAIL}`, (m, s) => pushLog(s, m[1], m[2], m[4], m[3])],
  [`(\\d) sets(?: (?:of|at|with))? ${N}${U}${SEP} ${N}(?: reps)?${TAIL}`, (m, s) => pushLog(s, m[2], m[3], m[4], m[1])],
  [`(?:(\\d) sets of|(\\d) (?:x|by)|(?:a |1 )?set of) (\\d+)(?![\\d.])(?: reps)?(?:(?: ,)? (?:at|with|on|for)(?: the)? ${N}(?! rir)${U}|(?: ,)? ${N} (lb|kg))${TAIL}`, (m, s) => pushLog(s, m[4] ?? m[6], m[5] ?? m[7], m[3], m[1] ?? m[2])],
  [`(?:(\\d) sets of|([2-6]) (?:x|by)|(?:a |1 )?set of) (\\d+)(?![\\d.])(?: reps)?(?! (?:lb|kg|x|by)\\b)${TAIL}`, (m, s) => pushLog(s, undefined, undefined, m[3], m[1] ?? m[2])],

  // Said in passing while logging: "I weigh 160 and did 8 reps"
  [`(?:i (?:weigh|weighed)(?: in at| in)?|(?:my )?bodyweight is|my weight is|im(?: at)?(?= \\d+(?:\\.\\d+)? (?:lb|kg) (?:bodyweight|today))) ${N}${U}(?: (?:bodyweight|today|now))?${TAIL}`, (m, s) => (s.canOrder && Number(m[1]) >= 60 ? (s.out.push({ kind: 'bodyweight', weight: toUnit(Number(m[1]), m[2], s.unit) }), true) : false)],

  // "8 reps of the ab wheel"
  ['(?:of|on|for|with)(?: the| my)? (?!\\d)(.+)', (m, s) => {
    const last = s.out.at(-1)
    if (last?.kind !== 'log' || s.out.at(-2)?.kind === 'goto') return false
    const hit = matchName(m[1]!, s.names, 0.8)
    return hit ? (s.out.splice(-1, 0, { kind: 'goto', exercise: hit.original }), consumed(m, hit)) : false
  }],

  ['(?:got|did|hit|managed) (\\d+(?:\\.\\d+)?) (?:on|of|with)(?: the| my)? (?!\\d)(.+)', (m, s) => {
    const hit = s.canLog ? matchName(m[2]!, s.names, 0.8) : null
    if (!hit) return false
    s.out.push({ kind: 'goto', exercise: hit.original })
    const n = m[1]!
    if (!(weightLike(Number(n)) ? pushLog(s, n, undefined, undefined) : pushLog(s, undefined, undefined, n))) { s.out.pop(); return false }
    return consumed([m[0], m[2]!], hit)
  }],
  // "hip thrust 225 for 9", when the full name is longer
  ['(?!\\d)([a-z]+(?: [a-z]+){0,4}?)(?= (?:(?:i )?(?:did|got|hit|at|with|for) )?\\d)', (m, s) => {
    const hit = s.canLog && !s.before.trim() ? matchName(m[1]!, s.names, 0.8) : null
    return hit ? (s.out.push({ kind: 'goto', exercise: hit.original }), true) : false
  }],

  // One set, both numbers
  [`(?:bodyweight|bw) (?:plus|and|with) ${N}${U}${SEP} ${N}${REPS}${TAIL}`, (m, s) => pushLog(s, m[1], m[2], m[3])],
  [`(?:bodyweight|bw)(?: ,)?(?: (?:for|x|by|times))? (\\d+)(?![\\d.])(?: reps)?${TAIL}`, (m, s) => (Number(m[1]) > 60 ? true : pushLog(s, undefined, undefined, m[1]))],
  [`${N}${U}${WHEN}${SEP} ${N}${REPS}${COUNT}${TAIL}`, (m, s) => {
    if (!pushLog(s, m[1], m[2], m[3], m[4] ?? m[5])) return s.canLog ? false : true
    // "130 for 8, 7 and 6" is three sets
    const more = /^(?:(?: ,)?(?: (?:and|then))? \d{1,2}(?: reps(?! (?:in|left)))?(?=$| ,| (?:and|then) \d| (?:but|im)\b))+/.exec(s.after)
    const first = s.out[s.out.length - 1] as Log
    if (!more || first.count) return true
    for (const r of more[0].match(/\d+/g)!) s.out.push({ ...first, reps: Number(r) })
    return m[0].length + more[0].length
  }],
  [`${N}${U}${WHEN}${GOT} ${N}(?: reps)?(?! sets)${TAIL}`, (m, s) => pushLog(s, m[1], m[2], m[3])],
  [`${N}${U}(?: ,)? ${N} (?:reps(?! (?:in|left)\\b)|times)${COUNT}${TAIL}`, (m, s) => (Number(m[1]) === 4 && !m[2] ? false : pushLog(s, m[1], m[2], m[3], m[4] ?? m[5]))],
  [`(\\d+)(?![\\d.])(?: reps)?(?: ,)?(?: (\\d) sets)? (?:at|with|on)(?: the)? ${N}(?! rir)${U}${TAIL}`, (m, s) => {
    const [a, b] = [Number(m[1]), Number(m[3])]
    return a >= 40 && b < 40 && !m[4] ? pushLog(s, m[1], undefined, m[3], m[2]) : pushLog(s, m[3], m[4], m[1], m[2])
  }],
  [`${N}${U}( ,)? (\\d+)(?![\\d.])${END}`, (m, s) => {
    const [w, r] = [Number(m[1]), Number(m[4])]
    // "10, 8" could be the reps of two sets, so after a comma the weight has to be clear.
    const ok = w > r && r <= 50 && r > 0 && (m[2] !== undefined || (!m[3] && w >= 10 && w % 2.5 === 0) || w > 30)
    return ok && /^(?:.*\b(?:did|got|hit|was|used|log|set|on|with|and|then|but) )?$/.test(s.before) ? pushLog(s, m[1], m[2], m[4]) : false
  }],

  // One set, one number
  ['same weight(?: and| ,)?(?: same)? reps\\b', (_, s) => pushLog(s, undefined, undefined, undefined)],
  [`same reps(?: ,)? (?:at|with|but|for) ${N}${U}`, (m, s) => pushLog(s, m[1], m[2], undefined)],
  [`same(?: weight| thing)?(?: again)?(?: ,)?(?: (?:for|x|but|and))?(?: i)?(?: only)?(?: (?:got|did|hit))?(?: only)? (\\d+)(?![\\d.])(?! (?:sets|more|lb|kg)\\b)(?: reps)?${TAIL}`, (m, s) => pushLog(s, undefined, undefined, m[1])],
  ['(?:same (?:again|thing|as (?:before|last|the last)(?: (?:set|one|1))?)|ditto)(?=$| ,| (?:and|but|then|im)\\b)', (_, s) => pushLog(s, undefined, undefined, undefined)],
  [`(?:4 )?(\\d+)(?![\\d.]) reps(?! (?:in|left|to go|more)\\b)${COUNT}${TAIL}`, (m, s) => pushLog(s, undefined, undefined, m[1], m[2] ?? m[3])],
  [`(?:got|did|hit|managed|only|that was|log)(?: only)? (?!${PAIR})(?!\\d+ (?:reps )?(?:at|with) \\d)${N}${U}${WHEN}${END}${TAIL}`, (m, s) => (m[2] || weightLike(Number(m[1])) ? pushLog(s, m[1], m[2], undefined) : pushLog(s, undefined, undefined, m[1]))],
  [`(?:used |with )?${N} (lb|kg)${WHEN}(?=$| ,)`, (m, s) => (s.before.trim() ? false : pushLog(s, m[1], m[2], undefined))],
  ['(?:log (?:it|that|this|the|my)(?: set)?|(?:finished|done with|did) (?:that|the|my|this) set|set (?:is )?done)(?=$| ,| (?:and|but|then|whats)\\b)', (_, s) => {
    // "130 for 8, log it" is one set
    return s.out.some((i) => i.kind === 'log') || / \d/.test(s.after) ? true : pushLog(s, undefined, undefined, undefined)
  }],
]

/** How far a goto phrase reaches: up to the last word that belongs to the name, so "go to hip thrust 130 for 8" still logs. */
function consumed(m: ArrayLike<string>, hit: Name): number {
  const lead = m[0]!.length - m[1]!.length
  const words = m[1]!.split(' ')
  let end = 0
  let at = 0
  for (const [i, w] of words.entries()) {
    if (w === ',' || i > hit.tokens.length + 3) break
    at += w.length + (i ? 1 : 0)
    if (hit.tokens.some((n) => sameWord(stem(w), n)) || (i === 0 && !end)) end = at
  }
  return lead + end
}

const COMPILED = RULES.map(([pattern, run]) => ({ re: new RegExp(`(?:${pattern})(?![^ ])`, 'y'), run }))

export function parse(text: string, ctx: ParseContext): Intent[] {
  const { before, note } = splitNote(text)
  let line = normalize(before, ctx.unit)
  const plates = new RegExp(`(\\d+(?:\\.\\d+)?) ${PER_SIDE}`).exec(line)
  line = line.replaceAll(` ${PER_SIDE}`, '')
  const names: Name[] = [...new Set(ctx.exerciseNames)]
    .map((original) => { const normal = normalize(original); return { original, normal, tokens: nameTokens(normal) } })
    .filter((n) => n.normal)
    .sort((a, b) => b.normal.length - a.normal.length)
  const out: Intent[] = []
  const s: Scan = { out, names, unit: ctx.unit, before: '', after: '', canLog: true, canOrder: true, ...(plates ? { perSide: Number(plates[1]) } : {}) }

  const lone = /^\d+(?:\.\d+)?$/.exec(line)
  if (lone && Number(line) > 0) {
    if (weightLike(Number(line))) pushLog(s, line, undefined, undefined)
    else pushLog(s, undefined, undefined, line)
  }

  let clause = 0
  for (let i = lone ? line.length : 0; i < line.length;) {
    s.before = line.slice(clause, i)
    s.canOrder = !NOT_AN_ORDER.test(s.before)
    s.canLog = !NOT_A_LOG.test(s.before) || (LOG_ORDER.test(s.before) && s.canOrder)
    let next = -1

    // "hip thrust 130 for 8" and "130 for 8 on hip thrust" name the exercise the set belongs to.
    const name = names.find((n) => (`${line} `).startsWith(`${n.normal} `, i) || (`${line} `).startsWith(`${n.normal}s `, i))
    if (name) {
      const end = i + name.normal.length + (line[i + name.normal.length] === 's' ? 1 : 0)
      const last = out[out.length - 1]
      if (s.canLog && /^(?: ,)?(?: (?:i )?(?:did|got|hit|at|with|for))? \d/.test(line.slice(end))) {
        out.push({ kind: 'goto', exercise: name.original })
        next = end
      } else if (last?.kind === 'log' && /^ ?(?:on|for|of)(?: the| my)? $/.test(s.before)) {
        out.splice(-1, 0, { kind: 'goto', exercise: name.original })
        next = end
      } else if (/\d/.test(name.normal)) next = end
    }

    for (const { re, run } of next < 0 ? COMPILED : []) {
      re.lastIndex = i
      const m = re.exec(line)
      if (!m) continue
      s.after = line.slice(i + m[0].length)
      const result = run(m, s)
      if (result === false) continue
      next = i + (typeof result === 'number' ? result : m[0].length)
      break
    }

    if (next >= 0) {
      clause = next
      i = next
      while (line[i] === ' ') i++
      continue
    }
    const space = line.indexOf(' ', i)
    const word = line.slice(i, space < 0 ? undefined : space)
    i = space < 0 ? line.length : space + 1
    if (/^(?:,|but|then|and)$/.test(word)) clause = i
  }
  if (note) out.push(note)
  return out
}
