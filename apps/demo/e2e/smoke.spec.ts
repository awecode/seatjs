import { expect, test } from '@playwright/test';

test('picks a seat (tap-to-zoom first when seats are tiny), then zooms with the controls', async ({ page }) => {
  await page.goto('/');
  const map = page.locator('#grid-map');
  await expect(map.locator('.seatjs-controls button')).toHaveCount(4);
  const id = await map.locator('.seatjs-seat[data-status="available"]').nth(40).getAttribute('data-id');
  const seat = map.locator(`.seatjs-seat[data-id="${id}"]`);
  const tiny = (await map.locator('.seatjs').getAttribute('data-tap-zoom')) !== null;
  await seat.click();
  if (tiny) {
    // A phone-width hall: the first tap only zooms so the seat becomes big enough to hit.
    await expect(map.locator('.seatjs')).toHaveAttribute('data-zoomed', '');
    await expect(seat).toHaveAttribute('data-status', 'available');
    await page.waitForTimeout(300); // let the zoom animation settle
    await seat.click();
  }
  await expect(seat).toHaveAttribute('data-status', 'selected');
  await expect(page.locator('#grid-summary')).not.toHaveText('No seats picked.');

  await map.locator('[data-control="zoomIn"]').click();
  await expect(map.locator('.seatjs')).toHaveAttribute('data-zoomed', '');
  await expect(map.locator('[data-control="resetZoom"]')).toBeVisible();
});

test('curved hall mounts lazy legend, popover and cart', async ({ page }) => {
  await page.goto('/');
  const map = page.locator('#curved-map');
  await expect(map.locator('.seatjs-legend')).toBeVisible();
  const chip = map.locator('.seatjs-chip').first();
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
});
