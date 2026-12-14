import { expect, test } from '@playwright/test';

test('80k-seat stadium renders under 1s with 4x CPU throttle, uses overview LOD, culls on zoom, and picks a seat', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  await page.goto('/stadium.html');

  const map = page.locator('#stadium-map');
  await expect(map.locator('.seatjs-section-lod')).toHaveCount(40);
  await expect(map.locator('.seatjs-seat')).toHaveCount(0);

  const bench = await page.evaluate(() => {
    const b = (window as unknown as { __seatjsBench?: { renderMs: number; seatCount: number; domSeats: number } }).__seatjsBench;
    return b ? { renderMs: b.renderMs, seatCount: b.seatCount, domSeats: b.domSeats } : null;
  });
  expect(bench).not.toBeNull();
  expect(bench!.seatCount).toBeGreaterThanOrEqual(80_000);
  expect(bench!.renderMs).toBeLessThan(1000);
  expect(bench!.domSeats).toBe(0);

  // Click a section in overview LOD to zoom in and mount culled seats.
  await map.locator('.seatjs-section-lod').first().click();

  await expect
    .poll(async () => map.locator('.seatjs-seat').count(), { timeout: 5000 })
    .toBeGreaterThan(0);

  const mounted = await map.locator('.seatjs-seat').count();
  expect(mounted).toBeGreaterThan(0);
  expect(mounted).toBeLessThan(5000);

  // Let the zoomTo animation settle, then pick an available seat inside the visible viewport.
  await page.waitForTimeout(450);
  const id = await page.evaluate(() => {
    const vp = document.querySelector('#stadium-map .seatjs-viewport')!.getBoundingClientRect();
    const seats = [...document.querySelectorAll('#stadium-map .seatjs-seat[data-status="available"]')];
    const cx = vp.left + vp.width / 2;
    const cy = vp.top + vp.height / 2;
    let best: { id: string; dist: number } | null = null;
    for (const el of seats) {
      const r = el.getBoundingClientRect();
      if (r.left < vp.left + 8 || r.right > vp.right - 8 || r.top < vp.top + 8 || r.bottom > vp.bottom - 8) continue;
      const d = Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy);
      const sid = el.getAttribute('data-id');
      if (sid && (!best || d < best.dist)) best = { id: sid, dist: d };
    }
    return best?.id ?? null;
  });
  expect(id).toBeTruthy();

  const seat = map.locator(`.seatjs-seat[data-id="${id}"]`);
  const tiny = (await map.locator('.seatjs').getAttribute('data-tap-zoom')) !== null;
  await seat.click();
  if (tiny) {
    await expect(seat).toHaveAttribute('data-status', 'available');
    await page.waitForTimeout(450);
    await seat.click();
  }
  await expect(seat).toHaveAttribute('data-status', 'selected');
});
