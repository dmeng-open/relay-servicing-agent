import { expect, test, type Page } from '@playwright/test'

/**
 * Screenshot matrix for design review: every primary page at the five review widths.
 * Opt-in (VIEWPORTS=1) because it only produces images. Needs the real stack in fixture mode.
 */
test.skip(process.env.VIEWPORTS !== '1', 'set VIEWPORTS=1 to capture the review matrix')

const OUT = process.env.SHOTS_DIR ?? '../docs/screenshots/after/viewports'
const SIZES = [
  { name: '1920', width: 1920, height: 1080 },
  { name: '1440', width: 1440, height: 900 },
  { name: '1280', width: 1280, height: 800 },
  { name: '768', width: 768, height: 1024 },
  { name: '390', width: 390, height: 844 },
]

async function ask(page: Page, scenario: string) {
  const select = page.getByLabel('Demo scenario')
  await expect(select.locator('option')).not.toHaveCount(0)
  const label = await select.locator('option', { hasText: scenario }).first().textContent()
  await select.selectOption({ label: label ?? '' })
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByRole('button', { name: 'View trace' }).last()).toBeVisible({ timeout: 20_000 })
}

for (const size of SIZES) {
  test(`pages at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: /what can I help with/ })).toBeVisible()
    await page.screenshot({ path: `${OUT}/${size.name}-workspace-welcome.png` })

    await ask(page, 'Payment due after return')
    await page.getByLabel('You said').last().scrollIntoViewIfNeeded()
    await page.locator('section[aria-label="Conversation"] > div').first().evaluate((el) => {
      const said = [...el.querySelectorAll('[aria-label="You said"]')].at(-1) as HTMLElement | undefined
      if (said) el.scrollTo(0, said.offsetTop - 24)
    })
    await page.screenshot({ path: `${OUT}/${size.name}-workspace-answer.png` })

    await page.goto('/runs')
    await expect(page.getByRole('row').nth(1)).toBeVisible()
    await page.screenshot({ path: `${OUT}/${size.name}-runs.png` })

    await page.goto('/evaluations')
    await expect(page.getByTestId('eval-meta')).toBeVisible()
    await page.screenshot({ path: `${OUT}/${size.name}-evaluations.png` })

    await page.goto('/personal-agent')
    await page.getByRole('button', { name: 'Issue read-only grant' }).click()
    await page.getByRole('button', { name: 'Submit investigation' }).click()
    await expect(page.getByTestId('delegated-result')).toBeVisible()
    await page.screenshot({ path: `${OUT}/${size.name}-personal-agent.png` })
  })
}
