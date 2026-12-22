import { randomInt } from 'node:crypto';
import { test, expect } from '@playwright/test';

/**
 * The critical customer path end to end: search → quote → hold → demo payment → confirmed
 * booking, verified independently on /my-bookings rather than trusting in-page React state.
 * Needs DEMO_CHECKOUT=true (phone OTP is always "123456"; GET/POST bookings/:id/demo-payment
 * is reachable) and infra/local-catalog.sql seeded (a published city/dhaka/dhaka mpv route
 * plus its resources) -- see the "Apply database migrations" CI step and local docker-compose
 * migrate service, both of which load it when DEMO_CHECKOUT is enabled.
 */
test('customer can search, quote, hold, pay via demo checkout, and see a confirmed booking', async ({ page, baseURL }) => {
  const phone = '017' + String(randomInt(10_000_000, 99_999_999));
  const consoleErrors: string[] = [];
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });

  await page.goto('/login?for=booking');
  await page.fill('input[name="phone"]', phone);
  await page.getByRole('button', { name: /Send code/ }).click();
  await page.locator('input[name="code"]').waitFor();
  await page.fill('input[name="code"]', '123456');
  await page.getByRole('button', { name: /Verify and sign in/ }).click();
  await page.waitForURL(/complete-profile|#booking|\/$/);

  if (page.url().includes('complete-profile')) {
    await page.fill('input[name="fullName"]', 'Smoke Test Customer');
    await page.getByRole('button', { name: /Save profile and continue/ }).click();
    await page.waitForURL(baseURL + '/');
  }

  await page.goto('/#booking');
  await page.locator('#booking-trip-form').waitFor();

  async function selectRegion(accessibleLabel: RegExp, searchText: string) {
    const combobox = page.getByRole('combobox', { name: accessibleLabel });
    await combobox.click();
    await combobox.fill(searchText);
    await page.getByRole('option', { name: new RegExp(searchText, 'i') }).first().click();
  }
  await selectRegion(/Pickup · Region/i, 'Other');
  await selectRegion(/Drop-off · Region/i, 'Other');

  await page.fill('input[name="pickup"]', 'House 12, Road 5, Gulshan');
  await page.fill('input[name="dropoff"]', 'House 99, Road 11, Banani');

  // Randomized rather than a fixed "tomorrow at 14:00" so repeated local runs against the same
  // database (and the only seeded mpv vehicle, which this route has exactly one of) don't collide
  // with a still-HELD booking from a previous run -- the same reason the backend's own test
  // fixtures jitter pickup windows (see test/support/fixtures.ts).
  const pickupDay = new Date(Date.now() + (1 + randomInt(0, 300)) * 24 * 60 * 60 * 1000);
  const pickupHour = String(randomInt(6, 22)).padStart(2, '0');
  await page.fill('input[name="date"]', pickupDay.toISOString().slice(0, 10));
  await page.fill('input[name="time"]', pickupHour + ':00');

  // The visual vehicle-class card hides its radio input behind custom styling, so a plain
  // click lands on the label overlay instead of the input Playwright resolved -- force it,
  // matching how a pointer click on the (visible, clickable) card itself would behave.
  const vehicleClass = page.locator('input[name="vehicleClass"][value="mpv"]');
  await vehicleClass.waitFor();
  await vehicleClass.check({ force: true });

  await page.getByRole('button', { name: /Continue to booking/ }).click();
  await expect(page.getByText('Fare breakdown')).toBeVisible({ timeout: 15_000 });

  const [bookResponse] = await Promise.all([
    page.waitForResponse(response => response.url().includes('/api/v1/bookings') && response.request().method() === 'POST'),
    page.getByRole('button', { name: /Book trip/ }).click(),
  ]);
  const booking = await bookResponse.json();
  expect(booking.status).toBe('HELD');

  const demoPayment = await page.evaluate(async bookingId => {
    const response = await fetch('/api/v1/bookings/' + bookingId + '/demo-payment', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}),
    });
    return { status: response.status, body: await response.json() };
  }, booking.id);
  expect(demoPayment.body.status).toBe('CONFIRMED');

  await page.goto('/my-bookings');
  const bookingCard = page.locator('article.booking-record').filter({ hasText: booking.booking_code });
  await expect(bookingCard.getByText('Confirmed')).toBeVisible();

  // The one expected console entry is the browser logging the pre-login GET /auth/session
  // probe's 401 response on the login page -- that's the normal "not signed in yet" result,
  // not an application error, and happens on every unauthenticated page load by design.
  const unexpected = consoleErrors.filter(text => !text.includes('401'));
  expect(unexpected).toEqual([]);
});
