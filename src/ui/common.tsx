import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Muscle, SetType } from '../domain/types'
import { DEFAULT_SETTINGS, db, getExercises } from '../data/db'

export const useExercises = () => useLiveQuery(getExercises, [])
export const useSettings = () => useLiveQuery(() => db.settings.get('settings'), []) ?? DEFAULT_SETTINGS

/** Muscle groups wear competition plate colours: blue push, yellow pull, green legs, red core. */
const GROUP: Record<Muscle, 'push' | 'pull' | 'legs' | 'core'> = {
  chest: 'push', shoulders: 'push', triceps: 'push', back: 'pull', biceps: 'pull', traps: 'pull', forearms: 'pull',
  quads: 'legs', glutes: 'legs', hamstrings: 'legs', calves: 'legs', abs: 'core',
}
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const Tag = ({ muscle }: { muscle: Muscle }) => <span className={`tag ${GROUP[muscle]}`}>{cap(muscle)}</span>
export const SET_TYPE: Record<SetType, string> = { straight: 'Straight sets', myorep: 'Myoreps', 'myorep-match': 'Myorep match' }
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const fmt = (n: number | null | undefined) => (n == null ? '–' : String(Math.round(n * 100) / 100))
export const shortDate = (t?: number) => (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '')

/** Tiny hash router, so Android's back button works. */
export const go = (route: string) => { location.hash = route }
export function useRoute() {
  const read = () => location.hash.slice(1) || 'workout'
  const [route, set] = useState(read)
  useEffect(() => { const f = () => { set(read()); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return route
}

const PATHS = {
  check: 'M5 12.5l4.5 4.5L19 7.5', x: 'M6 6l12 12M18 6L6 18', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', back: 'M15 5l-7 7 7 7',
  more: 'M12 5.5v.01M12 12v.01M12 18.5v.01', swap: 'M4 8h14l-3-3M20 16H6l3 3', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  grip: 'M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01', mic: 'M12 4a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-5 0v-5A2.5 2.5 0 0 1 12 4zM6 11.5a6 6 0 0 0 12 0M12 17.5V21',
  note: 'M5 4h14v11l-5 5H5zM14 20v-5h5M8.5 9h7M8.5 12.5h4', pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7', calendar: 'M4 6h16v14H4zM4 10.5h16M8.5 3.5v4M15.5 3.5v4',
  play: 'M8 5.5v13l11-6.5z', chart: 'M4 19h16M5 15l4.5-5 4 3L19 6',
  bar: 'M2 12h20M6 6.5v11M18 6.5v11M3.5 9v6M20.5 9v6', weeks: 'M4 6h16v14H4zM4 10.5h16M8.5 3.5v4M15.5 3.5v4M8 13.8v.01M12 13.8v.01M16 13.8v.01M8 17v.01M12 17v.01', lifter: 'M2.5 5h19M5 2.5v5M19 2.5v5M12 7.6a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 1 0 0-3.4M8 5l1.2 6.2L12 13.5l2.8-2.3L16 5M12 13.5V17l-3 4.5M12 17l3 4.5',
  plates: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 1 0 0-17M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5',
  info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 1 0 0-17M12 11v5M12 8v.01', down: 'M6 9.5l6 6 6-6', up: 'M6 14.5l6-6 6 6', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
}
export const Icon = ({ name }: { name: keyof typeof PATHS }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
export const IconButton = ({ icon, label, onClick, className = '' }: { icon: keyof typeof PATHS; label: string; onClick(): void; className?: string }) =>
  <button type="button" className={`iconbtn ${className}`} aria-label={label} title={label} onClick={onClick}><Icon name={icon} /></button>

/** Native modal dialog: focus trap, Escape and Android back come for free. */
export function Sheet({ title, onClose, children, footer, full }: { title: string; onClose(): void; children: ReactNode; footer?: ReactNode; /** Fills the screen, for sheets with a search field. */ full?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  // Keep a full sheet inside the space above the keyboard, also in browsers that lay it over the page.
  useEffect(() => {
    const view = window.visualViewport
    if (!full || !view) return
    const fit = () => ref.current?.style.setProperty('--room', `${view.height}px`)
    fit(); view.addEventListener('resize', fit)
    return () => view.removeEventListener('resize', fit)
  }, [full])
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return (
    <dialog ref={ref} className={full ? 'sheet full' : 'sheet'} aria-label={title} onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="sheetbody">
        <header><h2>{title}</h2><IconButton icon="x" label="Close" onClick={onClose} /></header>
        <div className="sheetscroll">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  )
}

export type MenuItem = { label: string; onClick(): void; danger?: boolean; disabled?: boolean } | false | undefined
export function Menu({ title, items, onClose }: { title: string; items: MenuItem[]; onClose(): void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <ul className="menu">{items.map((it) => it && <li key={it.label}><button type="button" disabled={it.disabled} className={it.danger ? 'danger' : ''} onClick={() => { onClose(); it.onClick() }}>{it.label}</button></li>)}</ul>
    </Sheet>
  )
}
export const Confirm = ({ title, body, action, onYes, onClose }: { title: string; body: string; action: string; onYes(): void; onClose(): void }) => (
  <Sheet title={title} onClose={onClose} footer={<><button type="button" className="quiet" onClick={onClose}>Cancel</button><button type="button" className="main" onClick={() => { onClose(); onYes() }}>{action}</button></>}><p>{body}</p></Sheet>
)
export function TextSheet({ title, label, value, multiline, onSave, onClose, children }: { title: string; label: string; value: string; multiline?: boolean; onSave(v: string): void; onClose(): void; children?: ReactNode }) {
  const [v, set] = useState(value)
  const save = () => { onSave(v.trim()); onClose() }
  return (
    <Sheet title={title} onClose={onClose} footer={<><button type="button" className="quiet" onClick={onClose}>Cancel</button><button type="button" className="main" onClick={save}>Save</button></>}>
      <label className="field">{label}{multiline ? <textarea autoFocus rows={4} value={v} onChange={(e) => set(e.target.value)} /> : <input autoFocus value={v} onChange={(e) => set(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />}</label>
      {children}
    </Sheet>
  )
}

export function Choice<T extends string | number>({ label, options, value, onChange }: { label: string; options: readonly (readonly [T, string])[]; value: T | undefined; onChange(v: T): void }) {
  return <div className="choice" role="group" aria-label={label}>{options.map(([v, text]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}</div>
}

/** Drag by the handle, or focus it and use the arrow keys. */
export function SortList<T extends { id: string }>({ items, onMove, children, name }: { items: T[]; onMove(from: number, to: number): void; children(item: T, i: number): ReactNode; name(item: T): string }) {
  const list = useRef<HTMLOListElement>(null)
  const [dragId, setDrag] = useState<string | null>(null)
  const live = useRef(items); live.current = items
  const over = (y: number) => {
    const from = live.current.findIndex((x) => x.id === dragId)
    const rows = [...list.current!.children].map((r) => r.getBoundingClientRect())
    const to = rows.findIndex((r, i) => (i < from && y < r.top + r.height / 2) || (i > from && y > r.top + r.height / 2 && (!rows[i + 1] || y < rows[i + 1]!.top + rows[i + 1]!.height / 2)))
    if (from >= 0 && to >= 0) onMove(from, to)
  }
  // Listen on the window: React moves the dragged row in the page, which would end a capture on the handle.
  const overRef = useRef(over); overRef.current = over
  useEffect(() => {
    if (!dragId) return
    const move = (e: PointerEvent) => overRef.current(e.clientY)
    const end = () => setDrag(null)
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end) }
  }, [dragId])
  return (
    <ol className="sort" ref={list}>{items.map((it, i) => (
      <li key={it.id} className={it.id === dragId ? 'dragging' : ''}>
        <button type="button" className="iconbtn grip" aria-label={`Move ${name(it)}. Use arrow keys.`}
          onPointerDown={(e) => { e.currentTarget.releasePointerCapture?.(e.pointerId); setDrag(it.id) }}
          onKeyDown={(e) => { const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (d && items[i + d]) { e.preventDefault(); onMove(i, i + d) } }}><Icon name="grip" /></button>
        {children(it, i)}
      </li>))}
    </ol>
  )
}
export const moved = <T,>(a: T[], from: number, to: number) => { const b = [...a]; b.splice(to, 0, ...b.splice(from, 1)); return b }
