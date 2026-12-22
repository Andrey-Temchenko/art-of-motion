import {test, expect} from '@playwright/test';
import type {Page} from '@playwright/test';

import {DATE_FORMATS} from '@/constants/dateFormats';

import {formatKyivDate, shiftDate, toKyivDate} from '@/lib/utils/kyivTime';

// Use the admin authentication state for the entire test file
test.use({storageState: 'playwright/.auth/admin.json'});

/**
 * Four days from today in Kyiv. supabase/seed.sql puts no slot on its weekday: the
 * upcoming slots are 2 hours and 3, 7, 14, 15 and 16 days after the reset, so they fall on the weekdays of
 * today and of the next three days. Four days still miss them when midnight or a clock change comes in between.
 */
const FREE_DATE = shiftDate(toKyivDate(new Date()), 4);
const FREE_WEEKDAY = formatKyivDate(FREE_DATE, 'EEEE');

/** The hour the templates start at. Each retry has its own, because the slot of the failed attempt stays. */
function startHour(): string {
  return String(18 - 2 * test.info().retry);
}

/**
 * The occurrence on the free date in the list. A template stops offering it once it is confirmed, so
 * there is at most one at a time. An open dialog hides it.
 */
function freeDateOccurrence(page: Page) {
  const date = formatKyivDate(FREE_DATE, DATE_FORMATS.DISPLAY_DATE_SHORT);
  return page.getByRole('row', {name: `${date} ${FREE_WEEKDAY} ${startHour()}:00`});
}

/** Creates a template on the free weekday, the same every time, and waits until the list offers its occurrence. */
async function createTemplate(page: Page) {
  await page
    .getByRole('button', {name: /create template/i})
    .first()
    .click();

  const dialog = page.getByRole('dialog');
  await dialog.locator('button[role="combobox"]').first().click();
  await page.getByRole('option').first().click();
  // The form opens with Monday and 18:00 chosen.
  await dialog.getByRole('combobox').filter({hasText: 'Monday'}).click();
  await page.getByRole('option', {name: FREE_WEEKDAY}).click();
  await dialog.getByRole('combobox').filter({hasText: '18'}).click();
  await page.getByRole('option', {name: startHour(), exact: true}).click();
  await dialog.getByRole('button', {name: /create/i}).click();

  await expect(page.getByText(/^template created$/i).first()).toBeVisible({timeout: 10000});
  await expect(dialog).toBeHidden();
  await expect(freeDateOccurrence(page)).toBeVisible();
}

/** Confirms the occurrence on the free date with the dialog's one button. */
async function confirmOccurrence(page: Page) {
  await freeDateOccurrence(page)
    .getByRole('button', {name: /^confirm$/i})
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', {name: /^confirm$/i})
    .click();
}

test.describe.serial('Admin Slot Templates', () => {
  test('Admin can create a template and confirm an occurrence', async ({page}) => {
    await page.goto('/en/admin/slot-templates');
    await createTemplate(page);

    await confirmOccurrence(page);

    await expect(page.getByText(/^slot created$/i).first()).toBeVisible({timeout: 10000});
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(freeDateOccurrence(page)).toBeHidden();
  });

  test('Admin sees the overlap text for an occurrence at the time of another slot', async ({page}) => {
    await page.goto('/en/admin/slot-templates');
    // The same day and time as the first template, so its occurrence overlaps the slot confirmed above.
    await createTemplate(page);

    await confirmOccurrence(page);

    await expect(page.getByText(/^another workout already takes this time$/i)).toBeVisible({timeout: 10000});
  });
});
