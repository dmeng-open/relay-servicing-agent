import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.SHOTS_DIR ?? '../docs/screenshots/after/mock'
const desktop = { width: 1440, height: 900 }
const mobile = { width: 390, height: 844 }

test.skip(process.env.RELAY_ADAPTER !== 'mock', 'UI mock suite runs only against the mock adapter')

const answered = (page: Page) => page.getByText('Every amount checked against these records').last()

async function ask(page: Page, scenarioLabel: RegExp) {
  await page.getByLabel('Demo scenario').selectOption({ label: (await page.getByRole('option', { name: scenarioLabel }).textContent()) ?? '' })
  await page.getByRole('button', { name: 'Send' }).click()
}

async function openTrace(page: Page) {
  await page.getByRole('button', { name: 'View trace' }).last().click()
  return page.getByRole('dialog', { name: 'Trace inspector' })
}

test('desktop refund journey reaches approval and replays idempotently', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  await expect(page.getByTestId('mode-badge')).toHaveText(/UI mock/)
  await expect(page.getByTestId('identity-banner')).toContainText('Maya Chen')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByRole('status').filter({ hasText: /Investigating/ })).toBeVisible()
  await expect(answered(page)).toBeVisible()
  await expect(page.getByRole('article', { name: 'Refund of $600.00' })).toContainText('$600.00')
  await expect(page.getByRole('region', { name: 'Policies Relay used' })).toContainText('Relay policy')

  const trace = await openTrace(page)
  await expect(trace.getByRole('list', { name: 'Tool calls' }).locator(':scope > li')).toHaveCount(5)
  await page.keyboard.press('Escape')
  await expect(trace).toHaveCount(0)

  await page.getByRole('button', { name: 'Review and approve' }).click()
  const dialog = page.getByRole('dialog', { name: 'Approve this action' })
  await expect(dialog).toContainText('Open a servicing case')
  await dialog.getByRole('button', { name: 'Approve and create case' }).click()
  const approval = page.getByTestId('approval-card')
  await expect(approval).toContainText('Case CASE-MOCK-1 created')
  await expect(dialog).toHaveCount(0)
  await approval.getByRole('button', { name: /Approve again/ }).click()
  await expect(approval).toContainText('Already created: case CASE-MOCK-1')
  await page.screenshot({ path: `${SHOTS}/desktop-workspace-approved.png` })
})

test('cancelling the approval dialog sends nothing', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  await page.getByRole('button', { name: 'Send' }).click()
  await page.getByRole('button', { name: 'Review and approve' }).click()
  await page.getByRole('dialog', { name: 'Approve this action' }).getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('dialog', { name: 'Approve this action' })).toHaveCount(0)
  await expect(page.getByTestId('approval-card')).toContainText('Awaiting approval')
})

test('welcome suggestions send a real question', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Hi Maya, what can I help with?' })).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/desktop-workspace-welcome.png` })
  await page.getByRole('region', { name: 'Suggested questions' }).getByRole('button', { name: 'Can you check my refund status?' }).click()
  await expect(page.getByLabel('You said')).toHaveText('Can you check my refund status?')
  await expect(answered(page)).toBeVisible()
})

test('citations lead to their source and the account panel shows only read records', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  const panel = page.getByRole('complementary', { name: 'Account' })
  await expect(panel).toContainText('No account records yet')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(answered(page)).toBeVisible()
  await expect(panel).toContainText('$450.00')
  await page.getByRole('button', { name: /^Source 1:/ }).click()
  await expect(page.getByRole('article', { name: 'Refund of $600.00' })).toBeFocused()
  await page.getByRole('button', { name: 'Hide account panel' }).click()
  await expect(panel).toHaveCount(0)
})

test('desktop ambiguity asks which loan and outage hands off', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  await ask(page, /Which loan/)
  await expect(page.getByRole('group', { name: 'Choose a loan' }).getByRole('button')).toHaveCount(2)
  await page.screenshot({ path: `${SHOTS}/desktop-workspace-clarify.png` })
  await ask(page, /Refund system timeout/)
  await expect(page.getByTestId('handoff-card')).toBeVisible()
  const trace = await openTrace(page)
  await expect(trace.getByRole('list', { name: 'Tool calls' }).getByText('Timed out', { exact: true })).toHaveCount(2)
  await page.keyboard.press('Escape')
  await page.screenshot({ path: `${SHOTS}/desktop-workspace-outage.png` })
})

test('reading earlier answers is not interrupted', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(answered(page)).toBeVisible()
  const scroller = page.locator('section[aria-label="Conversation"] > div').first()
  await scroller.evaluate((el) => el.scrollTo(0, 0))
  await expect(page.getByRole('button', { name: 'Jump to latest' })).toBeVisible()
  await page.getByRole('button', { name: 'Jump to latest' }).click()
  await expect(page.getByRole('button', { name: 'Jump to latest' })).toHaveCount(0)
})

test('mobile workspace uses slide-outs and a menu', async ({ page }) => {
  await page.setViewportSize(mobile)
  await page.goto('/')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(answered(page)).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/mobile-workspace-refund.png` })
  const trace = await openTrace(page)
  await expect(trace.getByRole('list', { name: 'Tool calls' }).locator(':scope > li')).toHaveCount(5)
  await page.screenshot({ path: `${SHOTS}/mobile-trace.png` })
  await page.keyboard.press('Escape')
  await expect(trace).toHaveCount(0)
  await page.getByRole('button', { name: 'Expand navigation menu' }).click()
  await expect(page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: /Agent Runs/ })).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/mobile-menu.png` })
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: /Agent Runs/ }).click()
  await expect(page.getByTestId('operator-banner')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeHidden()
})

test('operator pages and delegated agent', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(answered(page)).toBeVisible()
  await page.getByRole('link', { name: /Agent Runs/ }).click()
  await expect(page.getByTestId('operator-banner')).toBeVisible()
  await page.getByRole('row').nth(1).getByRole('button', { name: 'Trace' }).click()
  await expect(page.getByRole('dialog', { name: 'Run trace' }).getByRole('list', { name: 'Tool calls' }).locator(':scope > li')).toHaveCount(5)
  await page.screenshot({ path: `${SHOTS}/desktop-runs.png` })
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: /Evaluations/ }).click()
  await expect(page.getByText('No evaluation report yet')).toBeVisible()
  await expect(page.getByText('No retrieval report available')).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/desktop-evaluations-empty.png` })
  await page.getByRole('link', { name: /Personal Agent/ }).click()
  await page.getByRole('button', { name: 'Issue read-only grant' }).click()
  await expect(page.getByTestId('grant')).toContainText('relay-delegated')
  await page.getByRole('button', { name: 'Submit investigation' }).click()
  await expect(page.getByTestId('delegated-result')).toBeVisible()
  await page.getByRole('button', { name: 'Try to approve with the delegated token' }).click()
  await expect(page.getByRole('status').filter({ hasText: /Rejected as expected: 403/ })).toBeVisible()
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
  await expect(answered(page)).toBeVisible()
})
