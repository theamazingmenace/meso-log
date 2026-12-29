/** The whole data model. Everything here is plain JSON, so it can be stored, exported and re-imported as is. */

export const MUSCLES = [
  'chest', 'back', 'shoulders', 'triceps', 'biceps', 'quads',
  'glutes', 'hamstrings', 'calves', 'traps', 'forearms', 'abs',
] as const
export type Muscle = (typeof MUSCLES)[number]

/** How weight is loaded. `assisted` weight counts down: less help is harder. `bodyweight` has no weight field. */
export const EQUIPMENT = [
  'barbell', 'dumbbell', 'cable', 'machine', 'smith', 'bodyweight', 'weighted', 'assisted', 'other',
] as const
export type Equipment = (typeof EQUIPMENT)[number]

export type SetType = 'straight' | 'myorep' | 'myorep-match'
export type Priority = 'maintain' | 'grow' | 'emphasize'

export interface Exercise {
  id: string
  name: string
  muscle: Muscle
  equipment: Equipment
  custom: boolean
  /** Smallest weight jump available, in the user's unit. Falls back to a default per equipment. */
  increment?: number
  /** Weight of the bar or empty machine, for adding up plates. */
  bar?: number
  /** Plates go on one end only, like a landmine. */
  oneEnd?: boolean
  /** Standing note that shows every time this exercise comes up (seat height, grip). */
  note?: string
}

export interface PlanSlot { id: string; exerciseId: string; setType: SetType; sets: number }
export interface PlanDay { id: string; name: string; /** 0 = Sunday */ weekday: number; slots: PlanSlot[] }

export interface Meso {
  id: string
  name: string
  /** Total weeks. When `deload` is true the last one is the deload. */
  weeks: number
  deload: boolean
  days: PlanDay[]
  priorities: Partial<Record<Muscle, Priority>>
  status: 'draft' | 'active' | 'done'
  note?: string
  createdAt: number
  startedAt?: number
  finishedAt?: number
}

export interface Template { id: string; name: string; weeks: number; deload: boolean; days: PlanDay[]; createdAt: number }

/** Answers are 0..3 from least to most. Undefined = not answered. */
export interface Feedback {
  /** 0 none, 1 a little, 2 moderate, 3 a lot */
  joints?: 0 | 1 | 2 | 3
  /** 0 none, 1 low, 2 good, 3 amazing */
  pump?: 0 | 1 | 2 | 3
  /** 0 too easy, 1 about right, 2 at my limit, 3 too much */
  workload?: 0 | 1 | 2 | 3
  /** Soreness from the LAST session of this muscle. 0 never sore, 1 healed a while ago, 2 healed just in time, 3 still sore */
  soreness?: 0 | 1 | 2 | 3
}

export interface SetRow {
  id: string
  type: SetType
  /** Suggestions. Null = no basis for one, the user picks. */
  targetWeight: number | null
  targetReps: number | null
  /** What the user did (or has typed so far). */
  weight: number | null
  reps: number | null
  status: 'todo' | 'done' | 'skipped'
  /** Reps in reserve, when the user mentions it. */
  rir?: number
  doneAt?: number
}

export interface Entry {
  id: string
  exerciseId: string
  sets: SetRow[]
  note?: string
  feedback: Feedback
  /** What was done last time, copied in when the workout is built so the screen and voice need no lookup. */
  last?: { weight: number | null; reps: number | null }[]
  /** Set by a swap that is only for today: next week goes back to this exercise. */
  revertTo?: string
  /** One plain sentence on why the app suggested these numbers. */
  reason?: string
}

export interface Workout {
  id: string
  mesoId: string
  /** 1-based */
  week: number
  /** Index into meso.days */
  day: number
  name: string
  status: 'open' | 'done' | 'skipped'
  entries: Entry[]
  note?: string
  bodyweight?: number
  /** Built as the easy last week. Kept here because the meso's length can change later. */
  deload?: boolean
  /** The user changed its exercises, sets or name, so it must not be rebuilt from the plan. */
  edited?: boolean
  finishedAt?: number
}

export interface Settings { id: 'settings'; unit: 'lb' | 'kg'; speak: boolean; lastBackupAt?: number; /** On unless turned off. */ autoBackup?: boolean; introSeen?: boolean; /** Video id to when it was last opened. */ watched?: Record<string, number> }
