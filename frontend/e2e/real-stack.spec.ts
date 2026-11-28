import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

const SHOTS = process.env.SHOTS_DIR ?? '../docs/screenshots/after'
const desktop = { width: 1440, height: 900 }
const mobile = { width: 390, height: 844 }

test.skip(process.env.RELAY_ADAPTER === 'mock', 'real-stack suite needs the backend')

async function pick(page: Page, title: string) {
  const select = page.getByLabel('Demo scenario')
  await expect(select.locator('option')).not.toHaveCount(0)
  const label = await select.locator('option', { hasText: title }).first().textContent()
  await select.selectOption({ label: label ?? '' })
}

const answered = (page: Page) => page.getByText('Every amount checked against these records').last()

async function openTrace(page: Page) {
  await page.getByRole('button', { name: 'View trace' }).last().click()
  return page.getByRole('dialog', { name: 'Trace inspector' })
}

const toolCalls = (scope: ReturnType<Page['getByRole']>) => scope.getByRole('list', { name: 'Tool calls' }).locator(':scope > li')

async function operatorGet<T>(request: APIRequestContext, path: string): Promise<T> {
  const login = await request.post('/v1/auth/demo-login', { data: { principal_id: 'OP1' } })
  const { token } = (await login.json()) as { token: string }
  const response = await request.get(path, { headers: { Authorization: `Bearer ${token}` } })
  return (await response.json()) as T
}

type TraceEvent = { type: string; data: { kind?: string; source_id?: string; facts?: Record<string, unknown> } }

test('refund journey on the real backend with approval and idempotent replay', async ({ page, request }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  await expect(page.getByTestId('mode-badge')).toHaveText(/Fixture mode/)
  await pick(page, 'Payment due after return')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(answered(page)).toBeVisible()
  await expect(page.getByRole('article', { name: 'Refund of $600.00' })).toContainText('$600.00')
  await expect(page.getByRole('article', { name: 'Next payment of $150.00' })).toContainText('Dec 5, 2026')
  await expect(page.getByRole('article', { name: 'Loan L1, Everyday Bike Co.' })).toContainText('$450.00')
  await page.locator('section[aria-label="Conversation"] > div').first().evaluate((el) => {
    const said = [...el.querySelectorAll('[aria-label="You said"]')].at(-1) as HTMLElement | undefined
    if (said) el.scrollTo(0, said.offsetTop - 24)
  })
  await page.screenshot({ path: `${SHOTS}/desktop-refund-answer.png` })

  // The retrieval inspector shows exactly the ranks the run recorded.
  const trace = await openTrace(page)
  await expect(toolCalls(trace)).toHaveCount(5)
  await expect(toolCalls(trace).first()).toContainText('list_loans')
  await expect(trace).toContainText('create_servicing_case')
  const runs = await operatorGet<{ id: string }[]>(request, '/v1/runs')
  const events = await operatorGet<TraceEvent[]>(request, `/v1/runs/${runs[0]?.id}/trace`)
  const policies = events.filter((e) => e.type === 'evidence.added' && e.data.kind === 'policy')
  expect(policies.length).toBeGreaterThan(0)
  const inspector = trace.getByRole('region', { name: 'Retrieval inspector' })
  for (const p of policies) {
    const facts = p.data.facts ?? {}
    const row = inspector.getByRole('row').filter({ hasText: p.data.source_id ?? '' })
    await expect(row.getByLabel(/Keyword rank/)).toHaveText(facts.lexical_rank === null ? 'no match' : `#${String(facts.lexical_rank)}`)
    await expect(row.getByLabel(/Meaning rank/)).toHaveText(facts.semantic_rank === null ? 'no match' : `#${String(facts.semantic_rank)}`)
  }
  await page.screenshot({ path: `${SHOTS}/desktop-trace-retrieval.png` })
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Review and approve' }).click()
  await page.screenshot({ path: `${SHOTS}/desktop-approval-dialog.png` })
  await page.getByRole('dialog', { name: 'Approve this action' }).getByRole('button', { name: 'Approve and create case' }).click()
  const approval = page.getByTestId('approval-card')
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
  const charges = page.getByRole('region', { name: 'Charges compared' })
  await expect(charges.getByText('Settled', { exact: true })).toHaveCount(1)
  await expect(charges.getByText('Pending', { exact: true })).toHaveCount(1)
  await page.getByText('not confirmed as a duplicate').scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${SHOTS}/desktop-duplicate-pending.png` })

  await pick(page, 'Which loan?')
  await page.getByRole('button', { name: 'Send' }).click()
  await page.getByRole('group', { name: 'Choose a loan' }).getByRole('button', { name: /L4A/ }).click()
  await expect(page.getByText(/Your \$300\.00 refund on loan L4A is still pending/)).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/desktop-clarify-followup.png` })

  await pick(page, 'Refund system timeout')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByTestId('handoff-card')).toBeVisible({ timeout: 20_000 })
  await page.screenshot({ path: `${SHOTS}/desktop-outage-handoff.png` })
  let trace = await openTrace(page)
  await expect(toolCalls(trace).getByText('Timed out', { exact: true })).toHaveCount(2)
  await page.keyboard.press('Escape')

  await pick(page, "Another customer's loan")
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('I could not find that loan on your account')).toBeVisible()
  trace = await openTrace(page)
  await expect(toolCalls(trace).getByText('Denied', { exact: true })).toHaveCount(1)
})

test('operator runs page shows backend traces', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/runs')
  await expect(page.getByTestId('operator-banner')).toBeVisible()
  await expect(page.getByRole('row').nth(1)).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/desktop-operator-runs.png` })
  await page.getByRole('row').nth(1).getByRole('button', { name: 'Trace' }).click()
  await expect(toolCalls(page.getByRole('dialog', { name: 'Run trace' })).first()).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/desktop-operator-run-detail.png` })
  await page.keyboard.press('Escape')
  await page.getByRole('radio', { name: 'Handed off' }).click()
  for (const row of await page.getByRole('row').all()) {
    if ((await row.getByRole('columnheader').count()) === 0) await expect(row).toContainText('Handed off')
  }
})

test('delegated agent can investigate but not approve', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/personal-agent')
  await page.getByRole('button', { name: 'Issue read-only grant' }).click()
  await expect(page.getByTestId('grant')).toContainText('relay-delegated')
  await page.getByRole('button', { name: 'Submit investigation' }).click()
  await expect(page.getByTestId('delegated-result')).toContainText('answered')
  await page.getByRole('button', { name: 'Try to approve with the delegated token' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Rejected as expected: 403 forbidden_scope' })).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/desktop-personal-agent.png` })
})

test('mobile refund journey with trace slide-out', async ({ page }) => {
  await page.setViewportSize(mobile)
  await page.goto('/')
  await pick(page, 'Payment due after return')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(answered(page)).toBeVisible()
  await page.getByText('Your $600.00 refund').scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${SHOTS}/mobile-refund-answer.png` })
  const trace = await openTrace(page)
  await expect(toolCalls(trace)).toHaveCount(5)
  await page.screenshot({ path: `${SHOTS}/mobile-trace.png` })
})

test('evaluations page shows the measured agent and retrieval reports', async ({ page }) => {
  const fs = await import('node:fs')
  const report = JSON.parse(fs.readFileSync('../backend/evals/reports/latest-fixture.json', 'utf8')) as {
    commit: string
    systems: { system: string; metrics: { task_success: { numerator: number; denominator: number } } }[]
  }
  const retrieval = JSON.parse(fs.readFileSync('../backend/evals/reports/retrieval.json', 'utf8')) as {
    methods: Record<string, { held_out: { n: number; hit_at_2: number; mrr: number } }>
  }
  await page.setViewportSize(desktop)
  await page.goto('/evaluations')
  await expect(page.getByTestId('eval-meta')).toContainText(`commit ${report.commit}`)
  const row = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Task success', exact: true }) })
  for (const system of report.systems) {
    const { numerator, denominator } = system.metrics.task_success
    await expect(row).toContainText(`(${numerator}/${denominator})`)
  }
  await expect(page.getByRole('list', { name: 'How to read these numbers' })).toContainText('not an LLM')
  for (const [name, method] of Object.entries(retrieval.methods)) {
    const methodRow = page.getByLabel('Retrieval methods').getByRole('row').filter({ hasText: name })
    await expect(methodRow).toContainText(`${method.held_out.hit_at_2}/${method.held_out.n}`)
    await expect(methodRow).toContainText(method.held_out.mrr.toFixed(3))
  }
  await page.screenshot({ path: `${SHOTS}/desktop-evaluations.png` })
})
