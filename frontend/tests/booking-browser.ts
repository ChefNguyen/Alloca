import { chromium, expect, type Page } from '@playwright/test';
import { preview } from 'vite';
import { businessDate, dateAfter } from '../src/lib/bookingTime.ts';

const backend = 'http://127.0.0.1:18083';
if (process.env.ALLOCA_SMOKE_BASE_URL !== backend) throw Error('Use scripts/test-booking-live.ps1 -Browser');
const origin = 'http://127.0.0.1:15173';
const guest = 'guest@example.test';
const title = 'Guest E2E review';

async function mobile(page: Page) {
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function exercise(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/login');
  await page.getByLabel('Username').fill('booking-smoke-admin');
  await page.getByLabel('Password', { exact: true }).fill('Only-Smoke-123!');
  await button('Sign in').click();
  await page.locator('a[href="/my-bookings"]').first().click();
  await button('New reservation').click();
  const pick = async (label: string, name: RegExp) => {
    await page.getByRole('dialog', { name: 'New reservation' }).getByRole('button', { name: label, exact: true }).click();
    await page.getByRole('menuitemradio', { name }).click();
  };
  await pick('Resource', /Live smoke room/);
  const today = businessDate();
  const tomorrow = dateAfter(today, 1);
  await button('Date').click();
  if (today.slice(0, 7) !== tomorrow.slice(0, 7)) await button('Next month').click();
  await button(new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(tomorrow))).click();
  await pick('Start time', /^09:00$/);
  await pick('End time', /^10:00$/);
  await page.getByLabel('Reservation title').fill(title);
  const email = page.getByLabel('Attendees', { exact: true });
  await email.fill(guest);
  await expect(button('Confirm reservation')).toBeDisabled();
  await email.press('Enter');
  await expect(page.getByText(/Guests are saved without email invitations/)).toBeVisible();
  await button('Confirm reservation').click();
  const row = page.getByRole('row').filter({ hasText: title });
  const history = row.getByRole('button', { name: 'Details & history' });
  await history.click();
  await expect(page.getByRole('dialog')).toContainText(guest);
  await page.keyboard.press('Escape');
  await expect(history).toBeFocused();
  console.log('PASS reservation and guest persistence');
  const cancel = row.getByRole('button', { name: 'Cancel reservation' });
  await cancel.click();
  await page.keyboard.press('Escape');
  await expect(cancel).toBeFocused();
  await cancel.click();
  await button('Confirm cancellation').click();
  await expect(row).toContainText(/cancelled/i);
  await mobile(page);
  console.log('PASS cancellation and dialog focus');

  const bookings = '**/api/v1/bookings?*';
  await page.route(bookings, route => route.fulfill({ status: 503, json: { message: 'Isolated test' } }));
  await page.goto('/overview');
  await expect(page.getByText(/Could not load bookings/)).toBeVisible();
  await page.unroute(bookings);
  const recovered = page.waitForResponse(r => r.url().includes('/api/v1/bookings?') && r.ok());
  await button('Retry').click();
  await recovered;
  await expect(button('Retry')).toBeHidden();
  await mobile(page);
  console.log('PASS dashboard failure and retry');

  await page.goto('/analytics');
  const trend = button('Explore booking dates');
  await trend.hover();
  await expect(trend).toHaveCSS('cursor', 'crosshair');
  await expect(page.getByRole('tooltip')).toBeVisible();
  await page.locator('.analytics-status-list button').filter({ hasText: 'Completed' }).hover();
  const center = page.locator('.analytics-donut-readout');
  await expect(center).toContainText('Completed');
  await expect(center).not.toContainText('%');
  await expect(page.getByRole('tooltip')).toBeHidden();
  await page.locator('.analytics-weekday-target').first().hover();
  await expect(page.getByRole('tooltip')).toBeVisible();
  await mobile(page);
  expect(errors).toEqual([]);
  console.log('PASS analytics hover, labels and mobile page widths');
}

const server = await preview({ configFile: false, preview: {
  host: '127.0.0.1', port: 15173, strictPort: true, proxy: { '/api': backend },
} });
try {
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'chrome' : undefined });
  try {
    const page = await browser.newPage({ baseURL: origin, viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(8000);
    try {
      await exercise(page);
    } catch (error) {
      console.error(await page.evaluate(() => [...document.querySelectorAll('main *')]
        .filter(node => node.getBoundingClientRect().right > innerWidth)
        .slice(0, 20).map(node => [node.tagName, node.className, node.getBoundingClientRect().right])));
      console.error(page.url(), (await page.locator('body').innerText()).slice(-1100));
      throw error;
    }
  } finally { await browser.close(); }
} finally { await server.close(); }
