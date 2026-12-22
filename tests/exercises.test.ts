import { describe, expect, it } from 'vitest'
import { LIBRARY } from '../src/data/exercises'
import { MUSCLES, type Muscle } from '../src/domain/types'

const REQUIRED: [string, Muscle][] = [
  ['Dumbbell Lateral Raise (Super ROM)', 'shoulders'],
  ['Cable Rope Facepull', 'shoulders'],
  ['Dip (Weighted, Chest-Focused)', 'chest'],
  ['Bench Press (Incline, Medium Grip)', 'chest'],
  ['Dumbbell Lateral Raise (Seated)', 'shoulders'],
  ['EZ Bar Preacher Curl', 'biceps'],
  ['Pushup', 'chest'],
  ['Dumbbell Curl (Alternating)', 'biceps'],
  ['Back Extension', 'back'],
  ['Barbell Hip Thrust', 'glutes'],
  ['Stiff-Legged Deadlift', 'hamstrings'],
  ['Cable Triceps Pushdown (Bar)', 'triceps'],
  ['Cable Overhead Triceps Extension', 'triceps'],
  ['Pulldown (Normal Grip)', 'back'],
  ['Machine Pullover', 'back'],
  ['Prone Row', 'back'],
  ['Leg Extension', 'quads'],
  ['Deadlift', 'glutes'],
  ['Leg Press', 'quads'],
  ['Bulgarian Split Squat (Glute-Focused)', 'glutes'],
  ['Dip (Triceps-Focused)', 'triceps'],
]

const duplicates = (xs: string[]) => xs.filter((x, i) => xs.indexOf(x) !== i)

describe('exercise library', () => {
  it('has unique, well-formed ids', () => {
    expect(duplicates(LIBRARY.map((e) => e.id))).toEqual([])
    expect(LIBRARY.filter((e) => !/^lib(-[a-z0-9]+)+$/.test(e.id))).toEqual([])
  })

  it('has unique names, ignoring case', () => {
    expect(duplicates(LIBRARY.map((e) => e.name.toLowerCase()))).toEqual([])
  })

  it.each(MUSCLES)('has at least 8 exercises for %s', (muscle) => {
    expect(LIBRARY.filter((e) => e.muscle === muscle).length).toBeGreaterThanOrEqual(8)
  })

  it.each(REQUIRED)('includes %s under %s', (name, muscle) => {
    expect(LIBRARY.find((e) => e.name === name)).toMatchObject({ muscle, custom: false })
  })

  it('loads Prone Row as a machine', () => {
    expect(LIBRARY.find((e) => e.name === 'Prone Row')?.equipment).toBe('machine')
  })
})
