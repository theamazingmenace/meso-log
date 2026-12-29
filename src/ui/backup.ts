import { exportBackup, getSettings, saveSettings } from '../data/db'

/** The shared review page can't download files. */
export const PREVIEW = import.meta.env.MODE === 'preview'
/** iPhones open a downloaded file on top of the app, so there it stays a button. */
const APPLE_TOUCH = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const CAN_AUTO_BACKUP = !PREVIEW && !APPLE_TOUCH

const two = (n: number) => String(n).padStart(2, '0')
/** The time is in the name, so Chrome never asks about a file that already exists. */
export async function backupFile(): Promise<File> {
  const d = new Date()
  const name = `meso-backup-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.json`
  return new File([await exportBackup()], name, { type: 'application/json' })
}
export function toDownloads(f: File) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(f); a.download = f.name
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

/** Puts a copy in the Downloads folder, where clearing the browser can't reach it. Never gets in the way of training. */
export async function autoBackup(): Promise<void> {
  try {
    if (!CAN_AUTO_BACKUP || (await getSettings()).autoBackup === false) return
    toDownloads(await backupFile())
    await saveSettings({ lastBackupAt: Date.now() })
  } catch { /* The log itself is already saved. */ }
}
