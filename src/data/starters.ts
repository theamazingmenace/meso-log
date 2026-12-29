import type { PlanDay } from '../domain/types'
import { LIBRARY } from './exercises'

export interface Starter { id: string; name: string; about: string; weeks: number; deload: boolean; days: PlanDay[] }
type Row = readonly [exercise: string, sets: number]

const idOf = new Map(LIBRARY.map((e) => [e.name, e.id]))
const day = (key: string, weekday: number, name: string, rows: readonly Row[]): PlanDay => ({
  id: key, name, weekday,
  slots: rows.map(([exercise, sets], i) => {
    const exerciseId = idOf.get(exercise)
    if (!exerciseId) throw new Error(`Starter uses an unknown exercise: ${exercise}`)
    return { id: `${key}-${i}`, exerciseId, setType: 'straight', sets }
  }),
})

/** Common splits that train each big muscle at least twice a week and start low, because the app adds sets as weeks pass. */
export const STARTERS: readonly Starter[] = [
  { id: 'full-body', name: 'Full body', about: 'Your whole body in each workout. A good first meso.', weeks: 5, deload: true, days: [
    day('fb1', 1, 'Full body A', [['Leg Press', 3], ['Machine Chest Press (Flat)', 3], ['Cable Row (Close Grip)', 3], ['Leg Curl (Seated)', 2], ['Dumbbell Lateral Raise (Standing)', 2], ['Cable Crunch (Kneeling)', 2]]),
    day('fb2', 3, 'Full body B', [['Romanian Deadlift', 3], ['Dumbbell Shoulder Press (Seated)', 3], ['Pulldown (Normal Grip)', 3], ['Leg Extension', 2], ['Dumbbell Curl (Two-Arm)', 2], ['Cable Triceps Pushdown (Rope)', 2]]),
    day('fb3', 5, 'Full body C', [['Goblet Squat', 3], ['Dumbbell Bench Press (Incline)', 3], ['Dumbbell Row (Incline, Chest-Supported)', 3], ['Leg Curl (Lying)', 2], ['Cable Curl (Bar)', 2], ['Machine Calf Raise (Standing)', 3]]),
  ] },
  { id: 'upper-lower', name: 'Upper, lower', about: 'Four days, with two each for upper and lower body.', weeks: 5, deload: true, days: [
    day('ul1', 1, 'Upper A', [['Bench Press (Medium Grip)', 3], ['Cable Row (Close Grip)', 3], ['Dumbbell Lateral Raise (Standing)', 3], ['Dumbbell Curl (Incline)', 2], ['Cable Triceps Pushdown (Rope)', 2]]),
    day('ul2', 2, 'Lower A', [['Barbell Squat (High Bar)', 3], ['Leg Curl (Seated)', 3], ['Leg Extension', 2], ['Machine Calf Raise (Standing)', 3], ['Cable Crunch (Kneeling)', 2]]),
    day('ul3', 4, 'Upper B', [['Dumbbell Bench Press (Incline)', 3], ['Pulldown (Normal Grip)', 3], ['Machine Rear Delt Fly', 3], ['Cable Curl (Bar)', 2], ['Cable Overhead Triceps Extension', 2]]),
    day('ul4', 5, 'Lower B', [['Romanian Deadlift', 3], ['Leg Press', 3], ['Barbell Hip Thrust', 2], ['Machine Calf Raise (Seated)', 3], ['Reverse Crunch', 2]]),
  ] },
  { id: 'push-pull-legs', name: 'Push, pull, legs', about: 'Six shorter days. Best if you like being in the gym often.', weeks: 5, deload: true, days: [
    day('ppl1', 1, 'Push A', [['Bench Press (Medium Grip)', 3], ['Dumbbell Shoulder Press (Seated)', 2], ['Dumbbell Lateral Raise (Standing)', 2], ['Cable Triceps Pushdown (Rope)', 3]]),
    day('ppl2', 2, 'Pull A', [['Pulldown (Normal Grip)', 3], ['Cable Row (Close Grip)', 2], ['Cable Rope Facepull', 2], ['Dumbbell Curl (Incline)', 3]]),
    day('ppl3', 3, 'Legs A', [['Barbell Squat (High Bar)', 3], ['Leg Curl (Seated)', 3], ['Leg Extension', 2], ['Machine Calf Raise (Standing)', 3]]),
    day('ppl4', 4, 'Push B', [['Dumbbell Bench Press (Incline)', 3], ['Machine Chest Fly', 2], ['Cable Lateral Raise (Single-Arm)', 2], ['Cable Overhead Triceps Extension', 3]]),
    day('ppl5', 5, 'Pull B', [['Machine Row (Seated)', 3], ['Pulldown (Neutral Grip)', 2], ['Machine Rear Delt Fly', 2], ['Dumbbell Hammer Curl', 3]]),
    day('ppl6', 6, 'Legs B', [['Romanian Deadlift', 3], ['Leg Press', 3], ['Barbell Hip Thrust', 2], ['Machine Calf Raise (Seated)', 3]]),
  ] },
  { id: 'dumbbell', name: 'Dumbbells only', about: 'Three days with dumbbells and a bench, at home or in a busy gym.', weeks: 5, deload: true, days: [
    day('db1', 1, 'Dumbbells A', [['Goblet Squat', 3], ['Dumbbell Bench Press (Flat)', 3], ['Dumbbell Row (Single-Arm)', 3], ['Dumbbell Romanian Deadlift', 2], ['Dumbbell Lateral Raise (Standing)', 2]]),
    day('db2', 3, 'Dumbbells B', [['Dumbbell Romanian Deadlift', 3], ['Dumbbell Shoulder Press (Seated)', 3], ['Dumbbell Row (Incline, Chest-Supported)', 3], ['Dumbbell Curl (Alternating)', 2], ['Dumbbell Overhead Triceps Extension (Two-Arm)', 2], ['Dumbbell Calf Raise (Single-Leg)', 2]]),
    day('db3', 5, 'Dumbbells C', [['Bulgarian Split Squat (Quad-Focused)', 3], ['Dumbbell Bench Press (Incline)', 3], ['Dumbbell Pullover', 2], ['Dumbbell Hammer Curl', 2], ['Dumbbell Skullcrusher', 2], ['Reverse Crunch', 2]]),
  ] },
]
