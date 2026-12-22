import Dexie, { type EntityTable } from 'dexie'
import type { Exercise, Meso, Settings, Template, Workout } from '../domain/types'
import { LIBRARY } from './exercises'

class MesoDb extends Dexie {
  /** Custom exercises, plus edited copies of library ones (same id). */
  exercises!: EntityTable<Exercise, 'id'>
  mesos!: EntityTable<Meso, 'id'>
  workouts!: EntityTable<Workout, 'id'>
  templates!: EntityTable<Template, 'id'>
  settings!: EntityTable<Settings, 'id'>
  constructor() {
    super('meso')
    this.version(1).stores({
      exercises: 'id',
      mesos: 'id, status',
      workouts: 'id, mesoId, &[mesoId+week+day]',
      templates: 'id',
      settings: 'id',
    })
  }
}
export const db = new MesoDb()

export const DEFAULT_SETTINGS: Settings = { id: 'settings', unit: 'lb', speak: true }
export const getSettings = async () => (await db.settings.get('settings')) ?? DEFAULT_SETTINGS
export const saveSettings = async (patch: Partial<Settings>) => {
  await db.transaction('rw', db.settings, async () => { await db.settings.put({ ...(await getSettings()), ...patch }) })
}

export type ExerciseMap = Map<string, Exercise>
export async function getExercises(): Promise<ExerciseMap> {
  const map: ExerciseMap = new Map(LIBRARY.map((e) => [e.id, e]))
  for (const e of await db.exercises.toArray()) map.set(e.id, e)
  return map
}
/** Never undefined, so a deleted or unknown exercise cannot break a screen. */
export const exerciseIn = (map: ExerciseMap, id: string): Exercise =>
  map.get(id) ?? { id, name: 'Unknown exercise', muscle: 'chest', equipment: 'other', custom: true }

const TABLES = ['exercises', 'mesos', 'workouts', 'templates', 'settings'] as const
export async function exportBackup(): Promise<string> {
  const data: Record<string, unknown[]> = {}
  await db.transaction('r', db.tables, async () => { for (const t of TABLES) data[t] = await db.table(t).toArray() })
  return JSON.stringify({ app: 'meso', version: 1, savedAt: new Date().toISOString(), data })
}
/** Replaces everything. All or nothing: a bad file leaves the current data alone. */
export async function importBackup(json: string): Promise<void> {
  const file = JSON.parse(json)
  if (file?.app !== 'meso' || file.version !== 1 || TABLES.some((t) => !Array.isArray(file.data?.[t]))) throw new Error('Not a backup from this app')
  await db.transaction('rw', db.tables, async () => {
    for (const t of TABLES) { await db.table(t).clear(); await db.table(t).bulkAdd(file.data[t]) }
  })
}
