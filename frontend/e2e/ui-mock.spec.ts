import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.SHOTS_DIR ?? '../docs/screenshots/phase1'
const desktop = { width: 1440, height: 900 }
const mobile = { width: 390, height: 844 }

test.skip(process.env.RELAY_ADAPTER !== 'mock', 'UI mock suite runs only against the mock adapter')

async function ask(page: Page, scenarioLabel: RegExp) {
  await page.getByLabel('Demo scenario').selectOption({ label: (await page.getByRole('option', { name: scenarioLabel }).textContent()) ?? '' })
  await page.getByRole('button', { name: 'Send' }).click()
}

test('desktop refund journey reaches approval and replays idempotently', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  await expect(page.getByTestId('mode-badge')).toHaveText(/UI MOCK/)
  await expect(page.getByTestId('identity-banner')).toContainText('Maya Chen')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByRole('status').filter({ hasText: /Investigating/ })).toBeVisible()
  await expect(page.getByText('Answered with evidence')).toBeVisible()
  await expect(page.getByRole('article', { name: 'Refund R1' })).toContainText('$600.00')
  await expect(page.getByRole('list', { name: 'Tool calls' }).getByRole('listitem')).toHaveCount(5)
  const approval = page.getByTestId('approval-card')
  await approval.getByRole('button', { name: 'Approve and create case' }).click()
  await expect(approval).toContainText('Case CASE-MOCK-1 created')
  await approval.getByRole('button', { name: /Approve again/ }).click()
  await expect(approval).toContainText('Already created: case CASE-MOCK-1')
  await page.screenshot({ path: `${SHOTS}/desktop-workspace-refund.png`, fullPage: true })
  await page.getByLabel('Relay response').scrollIntoViewIfNeeded()
  await page.getByText('Your $600.00 refund').scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${SHOTS}/desktop-workspace-answer.png` })
})

test('desktop ambiguity asks which loan and outage hands off', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  await ask(page, /Which loan/)
  await expect(page.getByRole('group', { name: 'Choose a loan' }).getByRole('button')).toHaveCount(2)
  await page.screenshot({ path: `${SHOTS}/desktop-workspace-clarify.png` })
  await ask(page, /Refund system timeout/)
  await expect(page.getByText('Handed off to a specialist')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Tool calls' }).getByText('timeout')).toHaveCount(2)
  await page.screenshot({ path: `${SHOTS}/desktop-workspace-outage.png` })
})

test('trace inspector collapses on desktop', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  await expect(page.getByRole('complementary', { name: 'Trace inspector' })).toBeVisible()
  await page.getByRole('button', { name: 'Hide trace' }).click()
  await expect(page.getByRole('complementary', { name: 'Trace inspector' })).toHaveCount(0)
})

test('mobile workspace uses a trace drawer and menu', async ({ page }) => {
  await page.setViewportSize(mobile)
  await page.goto('/')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('Answered with evidence')).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/mobile-workspace-refund.png`, fullPage: true })
  await page.getByRole('button', { name: 'Trace', exact: true }).click()
  const drawer = page.getByRole('dialog', { name: 'Trace inspector' })
  await expect(drawer.getByRole('list', { name: 'Tool calls' }).getByRole('listitem')).toHaveCount(5)
  await page.screenshot({ path: `${SHOTS}/mobile-trace-drawer.png` })
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: /Agent Runs/ })).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/mobile-menu.png` })
})

test('operator pages and delegated agent', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('Answered with evidence')).toBeVisible()
  await page.getByRole('link', { name: /Agent Runs/ }).click()
  await expect(page.getByTestId('operator-banner')).toBeVisible()
  await page.getByRole('row').nth(1).getByRole('button', { name: 'Trace' }).click()
  await expect(page.getByRole('complementary', { name: 'Run trace' }).getByRole('listitem')).toHaveCount(5)
  await page.screenshot({ path: `${SHOTS}/desktop-runs.png` })
  await page.getByRole('link', { name: /Evaluations/ }).click()
  await expect(page.getByText('No evaluation report yet')).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/desktop-evaluations-empty.png` })
  await page.getByRole('link', { name: /Personal Agent/ }).click()
  await page.getByRole('button', { name: 'Issue read-only grant' }).click()
  await expect(page.getByTestId('grant')).toContainText('relay-delegated')
  await page.getByRole('button', { name: 'Submit investigation' }).click()
  await expect(page.getByTestId('delegated-result')).toBeVisible()
  await page.getByRole('button', { name: 'Try to approve with the delegated token' }).click()
  await expect(page.getByText(/Rejected as expected: 403/)).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/desktop-personal-agent.png`, fullPage: true })
})

test('keyboard reaches skip link, nav and composer with visible focus', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: /Workspace/ })).toBeFocused()
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement as Element).outlineStyle)
  expect(outline).toBe('solid')
  await page.getByLabel('Message').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Answered with evidence')).toBeVisible()
})
