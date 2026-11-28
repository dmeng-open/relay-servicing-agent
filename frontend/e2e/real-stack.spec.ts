import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.SHOTS_DIR ?? '../docs/screenshots/phase3'
const desktop = { width: 1440, height: 900 }
const mobile = { width: 390, height: 844 }

test.skip(process.env.RELAY_ADAPTER === 'mock', 'real-stack suite needs the backend')

async function pick(page: Page, title: string) {
  const select = page.getByLabel('Demo scenario')
  await expect(select.locator('option')).not.toHaveCount(0)
  const label = await select.locator('option', { hasText: title }).first().textContent()
  await select.selectOption({ label: label ?? '' })
}

const toolCalls = (page: Page) => page.getByRole('complementary', { name: 'Trace inspector' }).getByRole('list', { name: 'Tool calls' }).getByRole('listitem')

test('refund journey on the real backend with approval and idempotent replay', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  await expect(page.getByTestId('mode-badge')).toHaveText(/FIXTURE MODE/)
  await pick(page, 'Payment due after return')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('Answered with evidence')).toBeVisible()
  await expect(page.getByRole('article', { name: 'Refund R1' })).toContainText('$600.00')
  await expect(toolCalls(page)).toHaveCount(5)
  await expect(toolCalls(page).first()).toContainText('list_loans')
  await expect(page.getByTestId('approval-card')).toContainText('create_servicing_case')
  await page.getByText('Your $600.00 refund').scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${SHOTS}/desktop-refund-answer.png` })
  const approval = page.getByTestId('approval-card')
  await approval.getByRole('button', { name: 'Approve and create case' }).click()
  const created = approval.getByText(/^Case CASE-[0-9A-F]{10} created$/)
  await expect(created).toBeVisible()
  const caseId = (await created.textContent())?.match(/CASE-[0-9A-F]{10}/)?.[0]
  await approval.getByRole('button', { name: /Approve again/ }).click()
  await expect(approval).toContainText(`Already created: case ${caseId}`)
  await approval.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${SHOTS}/desktop-approval-replay.png` })
})

test('duplicate, clarify, outage and cross-customer scenarios', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  await pick(page, 'Possible duplicate payment')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('not confirmed as a duplicate')).toBeVisible()

  await pick(page, 'Which loan?')
  await page.getByRole('button', { name: 'Send' }).click()
  await page.getByRole('group', { name: 'Choose a loan' }).getByRole('button', { name: /L4A/ }).click()
  await expect(page.getByText(/Your \$300\.00 refund on loan L4A is still pending/)).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/desktop-clarify-followup.png` })

  await pick(page, 'Refund system timeout')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('Handed off to a specialist')).toBeVisible({ timeout: 20_000 })
  await expect(toolCalls(page).filter({ hasText: 'timeout' })).toHaveCount(2)
  await page.screenshot({ path: `${SHOTS}/desktop-outage-handoff.png` })

  await pick(page, "Another customer's loan")
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('I could not find that loan on your account')).toBeVisible()
  await expect(toolCalls(page).filter({ hasText: 'denied' })).toHaveCount(1)
})

test('operator runs page shows backend traces', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/runs')
  await expect(page.getByTestId('operator-banner')).toBeVisible()
  await expect(page.getByRole('row').nth(1)).toBeVisible()
  await page.getByRole('row').nth(1).getByRole('button', { name: 'Trace' }).click()
  await expect(page.getByRole('complementary', { name: 'Run trace' }).getByRole('list', { name: 'Tool calls' }).getByRole('listitem').first()).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/desktop-operator-runs.png` })
})

test('delegated agent can investigate but not approve', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/personal-agent')
  await page.getByRole('button', { name: 'Issue read-only grant' }).click()
  await expect(page.getByTestId('grant')).toContainText('relay-delegated')
  await page.getByRole('button', { name: 'Submit investigation' }).click()
  await expect(page.getByTestId('delegated-result')).toContainText('answered')
  await page.getByRole('button', { name: 'Try to approve with the delegated token' }).click()
  await expect(page.getByText('Rejected as expected: 403 forbidden_scope')).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/desktop-personal-agent.png` })
})

test('mobile refund journey with trace drawer', async ({ page }) => {
  await page.setViewportSize(mobile)
  await page.goto('/')
  await pick(page, 'Payment due after return')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('Answered with evidence')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Hide trace' })).toBeHidden()
  await page.getByText('Your $600.00 refund').scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${SHOTS}/mobile-refund-answer.png` })
  await page.getByRole('button', { name: 'Trace', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Trace inspector' }).getByRole('list', { name: 'Tool calls' }).getByRole('listitem')).toHaveCount(5)
  await page.screenshot({ path: `${SHOTS}/mobile-trace-drawer.png` })
})

test('evaluations page shows the measured report numbers', async ({ page }) => {
  const fs = await import('node:fs')
  const report = JSON.parse(fs.readFileSync('../backend/evals/reports/latest-fixture.json', 'utf8')) as {
    commit: string
    systems: { system: string; metrics: { task_success: { numerator: number; denominator: number } } }[]
  }
  await page.setViewportSize(desktop)
  await page.goto('/evaluations')
  await expect(page.getByTestId('eval-meta')).toContainText(`commit ${report.commit}`)
  const row = page.getByRole('row', { name: /^Task success ≥ 90%/ })
  for (const system of report.systems) {
    const { numerator, denominator } = system.metrics.task_success
    await expect(row).toContainText(`(${numerator}/${denominator})`)
  }
  await expect(page.getByRole('list', { name: 'How to read these numbers' })).toContainText('not an LLM')
  await page.screenshot({ path: `${SHOTS}/desktop-evaluations.png`, fullPage: true })
})
