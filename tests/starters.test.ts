import { describe, expect, it } from 'vitest'
import { LIBRARY } from '../src/data/exercises'
import { STARTERS } from '../src/data/starters'

const muscle = new Map(LIBRARY.map((e) => [e.id, e]))
describe.each(STARTERS.map((s) => [s.name, s] as const))('%s', (name, s) => {
  it('trains each big muscle on two days or more', () => {
    for (const m of ['chest', 'back', 'shoulders', 'quads'] as const)
      expect(s.days.filter((d) => d.slots.some((x) => muscle.get(x.exerciseId)!.muscle === m)).length, m).toBeGreaterThanOrEqual(2)
  })
  it('uses each weekday and each exercise in a day once', () => {
    expect(new Set(s.days.map((d) => d.weekday)).size).toBe(s.days.length)
    for (const d of s.days) expect(new Set(d.slots.map((x) => x.exerciseId)).size).toBe(d.slots.length)
  })
  it('needs only the kit it promises', () => {
    if (name === 'Dumbbells only') for (const d of s.days) for (const x of d.slots) expect(['dumbbell', 'bodyweight']).toContain(muscle.get(x.exerciseId)!.equipment)
  })
})
