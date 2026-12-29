const PLATES = ['--push', '--pull', '--core', '--mat']

/**
 * A burst of plates and a big check. `run` starts once the screen is covered, so the next page is ready when it clears.
 * Lives outside React because it spans two pages. With reduced motion there is only `run`.
 */
export function celebrate(run: () => void) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { run(); return }
  const from = document.activeElement?.closest('.dock')?.getBoundingClientRect()
  const el = document.createElement('div')
  el.className = 'cheer'
  el.setAttribute('aria-hidden', 'true')
  el.style.setProperty('--y', `${from ? from.top + from.height / 2 : innerHeight / 2}px`)
  el.innerHTML = '<svg viewBox="0 0 24 24"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5" /></svg>'
  for (let i = 0; i < 18; i++) {
    const p = document.createElement('i')
    const angle = (i / 18) * 2 * Math.PI + Math.random() * 0.3, far = 130 + Math.random() * 170, size = 18 + Math.random() * 30
    p.style.cssText = `--dx:${Math.cos(angle) * far}px;--dy:${Math.sin(angle) * far}px;--turn:${Math.random() * 540 - 270}deg;width:${size}px;color:var(${PLATES[i % PLATES.length]});animation-delay:${0.3 + Math.random() * 0.12}s`
    el.append(p)
  }
  document.body.append(el)
  navigator.vibrate?.([20, 60, 40])
  setTimeout(run, 430)
  setTimeout(() => el.classList.add('leaving'), 1350)
  setTimeout(() => el.remove(), 1700)
}
