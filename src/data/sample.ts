/** A made-up backup with three weeks of training and a workout missed yesterday. For tests and the shared review page only. */
export const sampleBackup = (now: Date) => {
  const back = (d: number) => { const t = new Date(now.getTime() - 4 * 36e5); t.setDate(t.getDate() - d); t.setHours(12, 0, 0, 0); return t.getTime() }
  const wd = (d: number) => new Date(back(d)).getDay()
  const ids = [['lib-pulldown-normal-grip', 120, 10], ['lib-dumbbell-curl-incline', 25, 12]] as const
  const legs = [['lib-leg-press', 270, 10], ['lib-leg-curl-seated', 90, 12]] as const
  const days = [{ id: 'a', name: 'Pull', weekday: wd(16), slots: [] }, { id: 'b', name: 'Legs', weekday: wd(15), slots: [] }]
  const work = (week: number, day: number, ago: number | null) => ({
    id: `w${week}${day}`, mesoId: 'm', week, day, name: day ? 'Legs' : 'Pull', status: ago === null ? 'open' : 'done', finishedAt: ago === null ? undefined : back(ago),
    entries: (day ? legs : ids).map(([exerciseId, kg, reps], i) => ({ id: `e${week}${day}${i}`, exerciseId, feedback: {}, ...(week > 1 ? { last: [0, 1, 2].map((n) => ({ weight: kg + week * 5 - 5, reps: reps - n })) } : {}), sets: [0, 1, 2].map((n) => ({ id: `s${week}${day}${i}${n}`, type: 'straight', targetWeight: kg + week * 5, targetReps: reps, weight: ago === null ? null : kg + week * 5, reps: ago === null ? null : reps - n, status: ago === null ? 'todo' : 'done', doneAt: ago === null ? undefined : back(ago) })) })),
  })
  return JSON.stringify({ app: 'meso', version: 1, data: { exercises: [], templates: [], settings: [], mesos: [{ id: 'm', name: 'Back block', weeks: 5, deload: true, days, priorities: {}, status: 'active', createdAt: 0, startedAt: back(16) }],
    workouts: [work(1, 0, 16), work(1, 1, 14), work(2, 0, 9), work(2, 1, 8), work(3, 0, 2), work(3, 1, null)] } })
}
