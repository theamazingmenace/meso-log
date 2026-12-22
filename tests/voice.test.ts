import { afterEach, describe, expect, it, vi } from 'vitest'
import { parse, type Intent } from '../src/voice/parse'
import { confirmLog, describeExercise, notUnderstood } from '../src/voice/reply'
import { listen, speak, speechSupported } from '../src/voice/speech'

const exerciseNames = ['Prone Row', 'Hip Thrust', 'Cable Triceps Pushdown', 'Incline Dumbbell Press', 'Lat Pulldown', '45 Degree Back Extension', 'Romanian Deadlift', 'Leg Press']
const p = (t: string, unit: 'lb' | 'kg' = 'lb') => parse(t, { exerciseNames, unit })
const log = (weight?: number, reps?: number, extra: object = {}): Intent => ({ kind: 'log', ...(weight !== undefined && { weight }), ...(reps !== undefined && { reps }), ...extra })
const left = (sets: number): Intent => ({ kind: 'remaining', sets })
const ask = (what: string, exercise?: string) => ({ kind: 'ask', what, ...(exercise && { exercise }) }) as Intent
const goto = (exercise: string): Intent => ({ kind: 'goto', exercise })
const note = (text: string, pin = false): Intent => ({ kind: 'note', text, pin })
const fix = (f: { weight?: number; reps?: number }): Intent => ({ kind: 'fix', ...f })

const cases: Record<string, [string, Intent[]][]> = {
  "the user's own words": [
    ["what's my first exercise", [ask('first')]],
    ["okay I did 130 this time for 8 sets, but I'm only gonna do one more set", [log(130, 8), left(1)]],
    ['okay I did 130 this time for 8 sets but im only gunna do one more set', [log(130, 8), left(1)]],
  ],
  'one set': [
    ['130 for 8', [log(130, 8)]],
    ['130 x 8', [log(130, 8)]],
    ['130x8', [log(130, 8)]],
    ['130 by 8', [log(130, 8)]],
    ['130 times 8', [log(130, 8)]],
    ['130 for ate', [log(130, 8)]],
    ['130 4 8 reps', [log(130, 8)]],
    ['4 8 reps', [log(undefined, 8)]],
    ['130 8', [log(130, 8)]],
    ['130, 8', [log(130, 8)]],
    ['1:30 for 8', [log(130, 8)]],
    ['135 pounds for 10 reps', [log(135, 10)]],
    ['135lbs for 10', [log(135, 10)]],
    ['8 reps at 130', [log(130, 8)]],
    ['got 8 at 130', [log(130, 8)]],
    ['10 with the 50s', [log(50, 10)]],
    ['did 130 and got 8', [log(130, 8)]],
    ['did 130, 8', [log(130, 8)]],
    ['got 8, 2 reps in the tank', [log(undefined, 8, { rir: 2 })]],
    ['did 130', [log(130)]],
    ['50 pound dumbbells for 12', [log(50, 12)]],
    ['50 pounds each hand for 12', [log(50, 12)]],
    ['tried 140 but only got 5', [log(140, 5)]],
    ['that was 8 reps not 7', [log(undefined, 8)]],
    ['I did 130 pounds, only got 6', [log(130, 6)]],
    ['130 for 3 sets', [log(130, 3)]],
    ['135 pounds', [log(135)]],
    ['eight reps', [log(undefined, 8)]],
    ['eight', [log(undefined, 8)]],
    ['got 8', [log(undefined, 8)]],
    ['I only got 7 that time', [log(undefined, 7)]],
    ['same weight, 7', [log(undefined, 7)]],
    ['same weight for eight', [log(undefined, 8)]],
    ['same again', [log()]],
    ['bodyweight for 12', [log(undefined, 12)]],
    ['body weight, twelve', [log(undefined, 12)]],
    ['bodyweight plus 25 for 8', [log(25, 8)]],
    ["I'll log 130 for 8", [log(130, 8)]],
    ['130 for 8, log it', [log(130, 8)]],
  ],
  'number words': [
    ['one thirty for eight', [log(130, 8)]],
    ['one thirty five for eight', [log(135, 8)]],
    ['one thirty-five for eight', [log(135, 8)]],
    ['a hundred and five for ten', [log(105, 10)]],
    ['one oh five for ten', [log(105, 10)]],
    ['one hundred thirty five by six', [log(135, 6)]],
    ['two twenty five for five', [log(225, 5)]],
    ['three fifteen for three', [log(315, 3)]],
    ['seventeen and a half for twelve', [log(17.5, 12)]],
    ['17 1/2 for 12', [log(17.5, 12)]],
    ['twelve point five for fifteen', [log(12.5, 15)]],
    ['12.5 for 15.', [log(12.5, 15)]],
    ['twenty fives for twelve', [log(25, 12)]],
    ['one thirty for eight one more set', [log(130, 8), left(1)]],
    ['did a hundred for ten and two more sets', [log(100, 10), left(2)]],
    ['that one was one thirty for eight', [log(130, 8)]],
  ],
  'several sets': [
    ['3 sets of 10 at 100', [log(100, 10, { count: 3 })]],
    ['three sets of ten at a hundred', [log(100, 10, { count: 3 })]],
    ['100 for 3 sets of 10', [log(100, 10, { count: 3 })]],
    ['100 for 10 for 3 sets', [log(100, 10, { count: 3 })]],
    ['3 by 10 at 100', [log(100, 10, { count: 3 })]],
    ['3 x 10', [log(undefined, 10, { count: 3 })]],
    ['did two sets of eight', [log(undefined, 8, { count: 2 })]],
    ['a set of 8 at 130', [log(130, 8)]],
    ['130 for 8, 7 and 6', [log(130, 8), log(130, 7), log(130, 6)]],
    ['130 for 8 and then 120 for 10', [log(130, 8), log(120, 10)]],
  ],
  'reps in reserve': [
    ['130 for 8 with two in reserve', [log(130, 8, { rir: 2 })]],
    ['130 for 8, 2 RIR', [log(130, 8, { rir: 2 })]],
    ['130 for 8 at 2 rir', [log(130, 8, { rir: 2 })]],
    ['got 8 reps, 1 rep in the tank', [log(undefined, 8, { rir: 1 })]],
    ['130 for 8 rpe 9', [log(130, 8, { rir: 1 })]],
    ['130 for 8 to failure', [log(130, 8, { rir: 0 })]],
    ['two in reserve', []],
  ],
  units: [['60 kilos for 8', [log(132.5, 8)]]],
  'sets left': [
    ['only doing one more set', [left(1)]],
    ['two more sets', [left(2)]],
    ['one more', [left(1)]],
    ['I have 2 sets left', [left(2)]],
    ['another set', [left(1)]],
    ['that was my last set', [left(0)]],
    ['that was the last one', [left(0)]],
    ['no more sets', [left(0)]],
    ["I'm done with this exercise", [left(0)]],
    ['this is my last set', [left(1)]],
    ['130 for 8 and that was my last set', [log(130, 8), left(0)]],
  ],
  questions: [
    ["what's next", [ask('next')]],
    ["what's next?", [ask('next')]],
    ['next exercise', [ask('next')]],
    ['next', [ask('next')]],
    ['what do I do next', [ask('next')]],
    ['what did I do last time', [ask('last-time')]],
    ['what did I do last time on hip thrust', [ask('last-time', 'Hip Thrust')]],
    ['how much did I do on the hip thrusts last time', [ask('last-time', 'Hip Thrust')]],
    ["what's my last weight", [ask('last-time')]],
    ['how many sets left', [ask('left')]],
    ['how many more sets do I have', [ask('left')]],
    ["what's my workout today", [ask('plan')]],
    ['what am I doing today', [ask('plan')]],
    ['what exercise am I on', [ask('current')]],
    ['130 for 8, what’s next?', [log(130, 8), ask('next')]],
    ['130 for 8 what did I do last time', [log(130, 8), ask('last-time')]],
  ],
  notes: [
    ['note seat on 4', [note('seat on 4')]],
    ['add a note Elbows felt GREAT today', [note('Elbows felt GREAT today')]],
    ['Make a note that the seat is at 4', [note('the seat is at 4')]],
    ['always remember seat 4', [note('seat 4', true)]],
    ['pin a note: Use the Rogue handle', [note('Use the Rogue handle', true)]],
    ['130 for 8, note 135 for 6 next time', [log(130, 8), note('135 for 6 next time')]],
    ['one thirty for eight note left Elbow hurt', [log(130, 8), note('left Elbow hurt')]],
    ['on that note I am tired', []],
  ],
  moving: [
    ['go to hip thrust', [goto('Hip Thrust')]],
    ['switch to hip thrusts', [goto('Hip Thrust')]],
    ['switch to lat pull down', [goto('Lat Pulldown')]],
    ['go to the drone row', [goto('Prone Row')]],
    ['jump to tricep push downs', [goto('Cable Triceps Pushdown')]],
    ['skip to leg press', [goto('Leg Press')]],
    ['go to press', []],
    ['go to the gym', []],
    ['go to hip thrust, 225 for 10', [goto('Hip Thrust'), log(225, 10)]],
    ['go to hip thrust 225 for 10', [goto('Hip Thrust'), log(225, 10)]],
    ['hip thrust 225 for 10', [goto('Hip Thrust'), log(225, 10)]],
    ['225 for 10 on hip thrust', [goto('Hip Thrust'), log(225, 10)]],
    ['switch to 45 degree back extension', [goto('45 Degree Back Extension')]],
    ['skip this set', [{ kind: 'skip', target: 'set' }]],
    ['skip this exercise', [{ kind: 'skip', target: 'exercise' }]],
    ['skip the rest', [{ kind: 'skip', target: 'exercise' }]],
    ["finish workout", [{ kind: 'finish' }]],
    ["I'm done with the workout", [{ kind: 'finish' }]],
    ["130 for 8 and I'm done for today", [log(130, 8), { kind: 'finish' }]],
  ],
  corrections: [
    ['undo', [{ kind: 'undo' }]],
    ['undo that', [{ kind: 'undo' }]],
    ['scratch that', [{ kind: 'undo' }]],
    ['delete the last set', [{ kind: 'undo' }]],
    ['scratch that, 135 for 8', [{ kind: 'undo' }, log(135, 8)]],
    ['no, make that 9', [fix({ reps: 9 })]],
    ['no make it nine reps', [fix({ reps: 9 })]],
    ['actually 135', [fix({ weight: 135 })]],
    ['actually it was one thirty five', [fix({ weight: 135 })]],
    ['make that one thirty five for nine', [fix({ weight: 135, reps: 9 })]],
    ['change the weight to 20', [fix({ weight: 20 })]],
    ['change the reps to 9', [fix({ reps: 9 })]],
    ['scratch that, make it 9', [fix({ reps: 9 })]],
    ['130 for 8, no, make that 9', [log(130, 8), fix({ reps: 9 })]],
    ['actually one more set', [left(1)]],
    ['add a set', [{ kind: 'add-set' }]],
    ['add another set', [{ kind: 'add-set' }]],
    ['can you add two sets', [{ kind: 'add-set' }, { kind: 'add-set' }]],
  ],
  'not a log': ([
    'I have 2 kids', 'I got 8 hours of sleep', 'should I do 130 for 8', "I'm gonna do 130 for 8", 'last time I did 130 for 8',
    'I did 130 for 8 last week', 'I weigh 180 pounds', 'I paid 20 for 2 coffees', 'give me 2 minutes', 'wait 5 minutes',
    'warmed up with 95 for 10', "I'm not done with the workout", "don't skip this set", 'the gym closes at 9', 'I did 3 miles in 20 minutes',
    'hello there', '', '   ', 'one of these days', 'that one was hard', 'bodyweight is 180',
  ] as string[]).map((t) => [t, []]),
}

for (const [group, list] of Object.entries(cases)) {
  describe(`parse: ${group}`, () => {
    it.each(list)('%s', (text, expected) => { expect(p(text)).toEqual(expected) })
  })
}

describe('parse: context', () => {
  it('keeps the number when the unit matches, converts when it does not', () => {
    expect(p('60 kilos for 8', 'kg')).toEqual([log(60, 8)])
    expect(p('135 pounds for 8', 'kg')).toEqual([log(61, 8)])
  })
  it('does not guess between equal names, and copes with none', () => {
    expect(parse('go to row', { exerciseNames: ['Cable Row', 'Prone Row'], unit: 'lb' })).toEqual([])
    expect(parse('go to row', { exerciseNames: [], unit: 'lb' })).toEqual([])
  })
})

describe('reply', () => {
  const base = { name: 'Prone Row', setsLeft: 3, lastWeight: 115, lastReps: 6, targetWeight: null, targetReps: null, setType: 'myorep-match', unit: 'lb' } as const
  it("says the user's first example", () => {
    expect(describeExercise(base)).toBe("Prone row. You need to do 3 sets. Your last weight was 115 pounds for 6. You're set up for myorep match.")
  })
  it("says the user's second example", () => {
    expect(confirmLog({ weight: 130, reps: 8, setsLeft: 1, unit: 'lb' })).toBe('Okay, logged 130 for 8. One more set.')
  })
  it('omits what is missing', () => {
    expect(describeExercise({ ...base, setsLeft: 1, lastWeight: null, lastReps: null, setType: 'straight' })).toBe('Prone row. You need to do 1 set.')
    expect(describeExercise({ ...base, lastReps: null, setType: 'straight' })).toBe('Prone row. You need to do 3 sets. Your last weight was 115 pounds.')
    expect(describeExercise({ ...base, setsLeft: 0 })).toBe('Prone row. All sets done. Your last weight was 115 pounds for 6.')
  })
  it('mentions the target only when it is new', () => {
    expect(describeExercise({ ...base, targetWeight: 120, targetReps: 6, setType: 'straight' })).toContain('Today is set at 120 pounds for 6.')
    expect(describeExercise({ ...base, targetWeight: 115, targetReps: 6 })).not.toContain('Today')
  })
  it('handles bodyweight, kilos and decimals', () => {
    expect(describeExercise({ ...base, name: 'Romanian Deadlift', lastWeight: 62.5, unit: 'kg', setType: 'straight' })).toBe('Romanian deadlift. You need to do 3 sets. Your last weight was 62.5 kilos for 6.')
    expect(describeExercise({ ...base, lastWeight: null, lastReps: 8, targetReps: 9, setType: 'myorep' })).toBe("Prone row. You need to do 3 sets. Last time you did 8 reps. Today is set at 9 reps. You're set up for myoreps.")
    expect(confirmLog({ weight: null, reps: 8, setsLeft: 2, unit: 'lb' })).toBe('Okay, logged 8 reps. Two more sets.')
    expect(confirmLog({ weight: null, reps: 1, setsLeft: 2, unit: 'lb' })).toContain('1 rep.')
    expect(confirmLog({ weight: 17.5, reps: 12, setsLeft: 0, nextExercise: 'Hip Thrust', unit: 'lb' })).toBe('Okay, logged 17.5 for 12. Next is hip thrust.')
    expect(confirmLog({ weight: 100, reps: 12, setsLeft: 0, unit: 'lb' })).toBe('Okay, logged 100 for 12. That was the last set.')
  })
  it('has a fallback', () => { expect(notUnderstood()).toMatch(/didn't catch/) })
})

describe('speech', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })
  const callbacks = () => ({ onPartial: vi.fn(), onFinal: vi.fn(), onEnd: vi.fn() })
  type Fake = { onresult: ((e: unknown) => void) | null; onerror: ((e: unknown) => void) | null; onend: (() => void) | null }
  const setup = () => {
    const made: Fake[] = []
    class Rec implements Fake {
      onresult = null; onerror = null; onend = null
      constructor() { made.push(this) }
      start() {} stop() {} abort() {}
    }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec })
    const cb = callbacks()
    const handle = listen(cb)
    return { cb, handle, rec: made[0]! }
  }
  const results = (...r: [string, boolean][]) => ({ results: r.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })) })

  it('is safe without browser APIs', async () => {
    vi.stubGlobal('window', undefined)
    const cb = callbacks()
    expect(speechSupported()).toBe(false)
    listen(cb).stop()
    speak('hi')
    await Promise.resolve()
    expect(cb.onEnd.mock.calls).toEqual([['error']])
  })
  it('collapses cumulative finals into one', () => {
    const { cb, rec } = setup()
    rec.onresult!(results(['130', true]))
    rec.onresult!(results(['130', true], ['130 for', true], ['130 for 8', true]))
    rec.onresult!(results(['130', true], ['130 for', true], ['130 for 8', true], ['130 for 8', true]))
    const end = rec.onend!
    end(); end()
    expect(cb.onFinal.mock.calls).toEqual([['130 for 8']])
    expect(cb.onEnd.mock.calls).toEqual([['done']])
  })
  it('joins separate segments', () => {
    const { cb, rec } = setup()
    rec.onresult!(results(['130 for 8', true], [' one more set', false]))
    rec.onend!()
    expect(cb.onFinal).toHaveBeenCalledWith('130 for 8 one more set')
  })
  it('reports errors once', () => {
    const { cb, rec } = setup()
    const end = rec.onend!
    rec.onerror!({ error: 'service-not-allowed' })
    end()
    expect(cb.onEnd.mock.calls).toEqual([['not-allowed']])
    expect(cb.onFinal).not.toHaveBeenCalled()
  })
  it('ends after stop even if the browser never says so', () => {
    vi.useFakeTimers()
    const { cb, handle } = setup()
    handle.stop()
    vi.runAllTimers()
    expect(cb.onEnd.mock.calls).toEqual([['done']])
  })
})
