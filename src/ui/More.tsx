import { useRef, useState } from 'react'
import { exportBackup, importBackup, saveSettings } from '../data/db'
import { Intro } from './Intro'
import { sampleBackup } from '../data/sample'
import { Choice, Confirm, go, shortDate, useSettings } from './common'

/** The shared review page can't download files. */
const PREVIEW = import.meta.env.MODE === 'preview'

export function MoreView() {
  const s = useSettings()
  const file = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState('')
  const [incoming, setIncoming] = useState<string | null>(null)
  const [intro, setIntro] = useState(false)
  const saved = () => saveSettings({ lastBackupAt: Date.now() })
  const download = async () => {
    const d = new Date()
    const name = `meso-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`
    const f = new File([await exportBackup()], name, { type: 'application/json' })
    try {
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] })
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000) }
      await saved(); setMsg('Backup made.')
    } catch (e) { if ((e as Error).name !== 'AbortError') setMsg('That did not work here. Use Copy backup instead.') }
  }
  return (
    <main><header className="top"><h1>More</h1></header><div className="pad">
      {PREVIEW && <><h2>Test version</h2><p>Fill it with made-up training to see graphs and a missed day.</p><button type="button" className="main" onClick={() => setIncoming(sampleBackup(new Date()))}>Load sample training</button></>}
      <h2>Weight unit</h2><Choice label="Unit" options={[['lb', 'Pounds'], ['kg', 'Kilos']] as const} value={s.unit} onChange={(unit) => saveSettings({ unit })} />
      <p className="hint">This changes the label and the size of the jumps. Numbers you already logged stay as they are.</p>
      <label className="check"><input type="checkbox" checked={s.speak} onChange={(e) => saveSettings({ speak: e.target.checked })} />Say voice replies out loud</label>
      <h2>Backup</h2><p>Your training log lives on this phone only. Save a copy now and then, so a lost phone doesn't mean a lost log.</p>
      <p className="hint">{s.lastBackupAt ? `Last backup ${shortDate(s.lastBackupAt)}` : 'No backup yet'}</p>
      <div className="actions">{!PREVIEW && <button type="button" className="main" onClick={download}>Save backup</button>}
        <button type="button" className="quiet" onClick={async () => { try { await navigator.clipboard.writeText(await exportBackup()); await saved(); setMsg('Copied. Paste it somewhere safe.') } catch { setMsg('Copying is blocked here.') } }}>Copy backup</button>
        <button type="button" className="quiet" onClick={() => file.current?.click()}>Restore</button></div>
      <input ref={file} hidden type="file" accept="application/json,.json" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setIncoming(await f.text()) }} />
      <p role="status">{msg}</p>
      <h2>What you can say</h2><ul className="sayings">{['"What\'s my first exercise?"', '"130 for 8, one more set"', '"Same weight, 7"', '"Make that 9"', '"Undo"', '"Note: elbows felt good"', '"Always remember seat on 4"', '"Go to hip thrust"', '"What did I do last time?"', '"Finish workout"'].map((x) => <li key={x}>{x}</li>)}</ul>
      <h2>Videos and papers</h2><button type="button" className="quiet" onClick={() => go('learn')}>Open the library</button>
      <h2>How to use this app</h2><button type="button" className="quiet" onClick={() => setIntro(true)}>See the 3 steps</button>
    </div>
      {intro && <Intro onClose={(finished) => { setIntro(false); if (finished) go('mesos') }} />}
      {incoming && <Confirm title="Restore this backup?" body="It replaces everything in the app now." action="Restore" onClose={() => setIncoming(null)} onYes={async () => { try { await importBackup(incoming); setMsg('Restored.') } catch { setMsg("That file isn't a backup from this app. Nothing changed.") } }} />}
    </main>
  )
}
