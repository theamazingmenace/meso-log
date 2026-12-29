import { ExerciseView, ExercisesView } from './Exercises'
import { MesoView, MesosView, PlanView } from './Mesos'
import { FirstRun } from './Intro'
import { LearnView } from './Learn'
import { MoreView } from './More'
import { ProgressView } from './Progress'
import { WorkoutView } from './Workout'
import { Icon, useRoute } from './common'

const TABS = [['workout', 'Workout', 'bar'], ['mesos', 'Mesos', 'stack'], ['exercises', 'Exercises', 'list'], ['more', 'More', 'gear']] as const

export function App() {
  const route = useRoute()
  const cut = route.indexOf('-')
  const page = cut < 0 ? route : route.slice(0, cut)
  const id = cut < 0 ? '' : route.slice(cut + 1)
  const tab = page === 'plan' || page === 'meso' ? 'mesos' : page === 'exercise' || page === 'progress' ? 'exercises' : page === 'learn' ? 'workout' : page === 'log' ? 'workout' : page
  return (
    <>
      {page === 'mesos' ? <MesosView /> : page === 'plan' ? <PlanView key={id} id={id} /> : page === 'meso' ? <MesoView key={id} id={id} />
        : page === 'exercises' ? <ExercisesView /> : page === 'exercise' ? <ExerciseView key={id} id={id} /> : page === 'progress' ? <ProgressView /> : page === 'learn' ? <LearnView /> : page === 'more' ? <MoreView />
        : <WorkoutView key={id} id={id || undefined} />}
      <nav className="tabs" aria-label="Main">{TABS.map(([to, label, icon]) => <a key={to} href={`#${to}`} aria-current={tab === to ? 'page' : undefined}><Icon name={icon} />{label}</a>)}</nav>
      <FirstRun />
    </>
  )
}
