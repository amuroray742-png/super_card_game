import { test, expect } from '@playwright/test'
import { importFixture } from './helpers'
import { WEAPON_DEMOS, gateSprite, gateWeapon } from '../../src/core/config/art.ts'

for (const team of WEAPON_DEMOS) {
  test(`武器试映 ${team.key} 按需加载，缺图可回退，重播清掉受击残留`, async ({ page }) => {
    const errors: string[] = [],
      paths = new Set<string>()
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => paths.add(new URL(r.url()).pathname))
    await importFixture(page, 'weapon' + team.key, (save) => {
      save.settings.speed = 8
      save.settings.skipAnim = true
    })
    const path = (defId: string) => gateWeapon(gateSprite({ defId, side: 'ally' })!)?.path
    const missing = path(team.ids[0])!
    await page.route('**' + missing, (route) => route.abort())
    await page.setViewportSize({ width: 360, height: 800 })
    await page.goto('/#/settings')
    await page.getByTestId('gate-demo-' + team.key).click()
    const screen = page.locator('.gate-stage'),
      canvas = screen.locator('.battle-canvas')
    // 灼毒挂上后很快被队友引爆，只亮一秒多，要提前等着
    const poisoned = team.key === 'ranged' && page.waitForSelector('.gate-stage canvas[data-conditions]', { timeout: 14000 })
    await expect(canvas).toHaveAttribute('data-renderer', /webgl|layers/)
    await expect(canvas).toHaveAttribute('data-speed', '1')
    await expect(canvas).toHaveAttribute(
      'data-weapon',
      team.key === 'blades' ? /crescent|arrow|thrust|serpent|cleave|lance/ : /fan|bird|arc|pistol|music|vial/,
    )
    expect(paths.has(missing)).toBe(true)
    for (const other of WEAPON_DEMOS)
      if (other !== team) for (const id of other.ids) expect(paths.has(path(id)!)).toBe(false)
    await expect(canvas).toHaveAttribute('data-element', /金|木|水|火|土/, { timeout: 15000 })
    await poisoned
    await screen.getByText('重播', { exact: true }).click()
    await expect(canvas).toHaveAttribute('data-round', '1')
    await expect(canvas).not.toHaveAttribute('data-conditions', /.+/)
    await expect(canvas).not.toHaveAttribute('data-element', /.+/)
    await screen.getByTestId('battle-skip').click()
    expect(errors).toEqual([])
  })
}
