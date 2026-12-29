import { expect, test, type Page } from '@playwright/test'

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png` })
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

test('plan, train, finish and review a meso', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto('/')
  await page.getByRole('button', { name: 'Go to mesos' }).click()
  await page.getByRole('button', { name: 'Plan a meso' }).click()
  await page.getByLabel('Meso name').fill('Winter block')
  // One day is enough here.
  for (let i = 0; i < 3; i++) { await page.locator('.dayname').click(); await page.getByRole('button', { name: 'Remove day' }).click() }
  await page.getByRole('button', { name: 'Add exercises' }).click()
  await page.getByLabel('Search exercises').fill('prone row')
  await page.getByRole('button', { name: /^Prone Row/ }).click()
  await page.getByLabel('Search exercises').fill('hip thrust')
  await page.getByRole('button', { name: /^Barbell Hip Thrust/ }).click()
  await page.getByLabel('Search exercises').fill('Sled thing')
  await page.getByRole('button', { name: 'Create "Sled thing"' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await shot(page, '1-picker')
  await expect(page.getByRole('button', { name: 'Add 3' })).toBeVisible()
  await page.getByRole('button', { name: /^Create/ }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Add 3' }).click()
  await page.getByRole('button', { name: /Prone Row 3 sets/ }).click()
  await page.getByRole('button', { name: 'Myorep match' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByText('3 sets, myorep match')).toBeVisible()
  // Reorder with the keyboard, then back.
  await page.getByLabel(/Move Prone Row/).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.sort b').first()).toHaveText('Barbell Hip Thrust')
  await page.getByLabel(/Move Prone Row/).focus()
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('.sort b').first()).toHaveText('Prone Row')
  // Drag the first exercise to the bottom, then back to the top.
  const drag = async (from: number, to: number) => {
    const box = async (i: number) => (await page.locator('.grip').nth(i).boundingBox())!
    const a = await box(from), b = await box(to)
    await page.mouse.move(a.x + 20, a.y + 20); await page.mouse.down()
    await page.mouse.move(a.x + 20, b.y + (to > from ? 40 : 0), { steps: 15 }); await page.mouse.up()
  }
  await drag(0, 2)
  await expect(page.locator('.sort b').last()).toHaveText('Prone Row')
  await drag(2, 0)
  await expect(page.locator('.sort b').first()).toHaveText('Prone Row')
  await noSideScroll(page)
  await shot(page, '2-plan')
  await page.getByRole('button', { name: 'Start meso' }).click()
  await page.getByRole('button', { name: '4', exact: true }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()

  await expect(page.getByRole('heading', { name: /^Week 1/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Log set' })).toBeDisabled()
  await page.getByLabel('lb', { exact: true }).fill('115')
  await page.getByLabel('reps', { exact: true }).fill('10')
  await shot(page, '3-first-set')
  await page.getByRole('button', { name: 'Log set' }).click()
  await expect(page.getByText('Set 2 of 3')).toBeVisible()
  await expect(page.getByLabel('lb', { exact: true })).toHaveValue('115')
  // Voice panel, typed.
  await page.getByRole('button', { name: 'Talk to log' }).click()
  await page.getByLabel('Type instead').fill('okay I did 130 for 8 sets but only one more set')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Okay, logged 130 for 8. One more set.')).toBeVisible()
  await shot(page, '4-voice')
  await page.getByRole('button', { name: 'Close voice' }).click()
  await page.getByRole('button', { name: 'Log set' }).click()
  await expect(page.getByText('Any joint pain?')).toBeVisible()
  await shot(page, '5-feedback')
  await page.getByRole('group', { name: 'Any joint pain?' }).getByRole('button', { name: 'None' }).click()
  // A note, pinned.
  await page.getByRole('button', { name: 'Options for Prone Row' }).click()
  await page.getByRole('button', { name: 'Add a note' }).click()
  // Typing first, then pinning, keeps the text.
  await page.locator('#entry-note').fill('Chest pad on 4')
  await page.getByLabel('Pin to this exercise').check()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.pinned')).toHaveText('Chest pad on 4')

  for (let week = 1; week <= 4; week++) {
    await expect(page.getByRole('heading', { name: new RegExp(`^Week ${week}`) })).toBeVisible()
    if (week === 2) { await shot(page, '6-week2'); await page.getByRole('button', { name: 'All workouts' }).click(); await shot(page, '7-calendar'); await page.getByRole('button', { name: 'Close' }).click() }
    const log = page.getByRole('button', { name: 'Log set' })
    while (await log.isVisible()) {
      const count = await page.locator('.set.done').count()
      if ((await page.getByLabel('lb', { exact: true }).inputValue()) === '') await page.getByLabel('lb', { exact: true }).fill('200')
      if ((await page.getByLabel('reps', { exact: true }).inputValue()) === '') await page.getByLabel('reps', { exact: true }).fill('9')
      await log.click()
      await expect(page.locator('.set.done')).toHaveCount(count + 1)
    }
    await page.getByRole('button', { name: 'Finish workout' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Winter block' })).toBeVisible()
  await expect(page.getByText('Top sets, first to last')).toBeVisible()
  await noSideScroll(page)
  await page.screenshot({ path: 'test-results/shots/8-summary.png', fullPage: true })
  await page.getByRole('link', { name: 'Mesos' }).click()
  await expect(page.getByRole('heading', { name: 'Completed' })).toBeVisible()
  await page.getByRole('link', { name: 'Exercises' }).click()
  await shot(page, '9-exercises')
  expect(errors).toEqual([])
})

test('works with no signal after the first visit', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Go to mesos' })).toBeVisible()
})

const startPlan = async (page: Page) => { await page.goto('/#mesos'); await page.getByRole('button', { name: 'Plan a meso' }).click(); await page.waitForURL(/plan-/) }
const pick = async (page: Page, name: string) => { await page.getByLabel('Search exercises').fill(name); await page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click() }

test('search results stay visible above the keyboard', async ({ page }) => {
  await startPlan(page)
  await page.getByRole('button', { name: 'Add exercises' }).click()
  await page.getByLabel('Search exercises').fill('row')
  // The page shrinks to this when a phone keyboard opens.
  await page.setViewportSize({ width: 384, height: 380 })
  await expect(page.locator('.sheet .rows .row').nth(3)).toBeInViewport({ ratio: 1 })
  await page.locator('.sheet .rows .row').nth(1).click()
  await expect(page.getByRole('button', { name: 'Add 1' })).toBeInViewport({ ratio: 1 })
  await shot(page, '10-keyboard')
})

test('copies a day, with its set counts and types', async ({ page }) => {
  await startPlan(page)
  await page.getByRole('button', { name: 'Add exercises' }).click()
  for (const n of ['Prone Row', 'Leg Press', 'Pushup']) await pick(page, n)
  await page.getByRole('button', { name: 'Add 3' }).click()
  await page.getByRole('button', { name: /Prone Row 3 sets/ }).click()
  await page.getByRole('button', { name: 'Myorep match' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: /^Thu/ }).click()
  await page.getByRole('button', { name: 'Add exercises' }).click()
  await page.getByRole('button', { name: 'Mon, 3' }).click()
  await shot(page, '11-copy')
  await page.locator('.sheet .rows .row').filter({ hasText: 'Pushup' }).first().click()
  await page.getByRole('button', { name: 'Add 2' }).click()
  await expect(page.locator('.sort li')).toHaveCount(2)
  await expect(page.getByText('3 sets, myorep match')).toBeVisible()
  // The day it came from is unchanged.
  await page.getByRole('button', { name: /^Mon/ }).click()
  await expect(page.locator('.sort li')).toHaveCount(3)
})

test('two tabs on one plan never add to the wrong day', async ({ page, context }) => {
  await startPlan(page)
  const other = await context.newPage()
  await other.goto(page.url())
  await page.bringToFront()
  await page.getByRole('button', { name: /^Thu/ }).click()
  await page.getByRole('button', { name: 'Add exercises' }).click()
  await pick(page, 'Leg Press')
  await other.bringToFront()
  await other.getByRole('button', { name: /^Thu/ }).click()
  await other.locator('.dayname').click()
  await other.getByRole('button', { name: 'Remove day' }).click()
  await expect(other.getByRole('button', { name: /^Thu/ })).toHaveCount(0)
  await page.bringToFront()
  await page.getByRole('button', { name: 'Add 1' }).click()
  await expect(page.getByRole('alert')).toContainText("weren't added")
  await expect(page.locator('.sort li')).toHaveCount(0)
  // Adding again works, and the other tab sees it.
  await page.getByRole('button', { name: 'Add exercises' }).click()
  await pick(page, 'Leg Press')
  await page.getByRole('button', { name: 'Add 1' }).click()
  await expect(page.locator('.sort li')).toHaveCount(1)
  await other.bringToFront()
  await expect(other.locator('.sort li')).toHaveCount(1)
})
