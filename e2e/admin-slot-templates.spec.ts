import {test, expect} from '@playwright/test';
import type {Page} from '@playwright/test';

import {formatKyivDate, shiftDate, toKyivDate} from '@/lib/utils/kyivTime';

// Use the admin authentication state for the entire test file
test.use({storageState: 'playwright/.auth/admin.json'});

/**
 * The weekday four days from today in Kyiv, in English. supabase/seed.sql puts no slot on it: its slots
 * are 2 hours and 7, 14, 15 and 16 days after the reset, so they fall on the weekdays of today and of the
 * next two days. Four days still miss them when midnight or a clock change comes in between.
 */
const FREE_WEEKDAY = formatKyivDate(shiftDate(toKyivDate(new Date()), 4), 'EEEE');

/** The button of each occurrence in the list; an open dialog hides them. */
function occurrenceButtons(page: Page) {
  return page.getByRole('button', {name: /^(confirm|подтвердить)$/i});
}

/**
 * Creates a template on the free weekday at the form's default time, the same every time, and waits
 * until the list offers its occurrences.
 */
async function createTemplate(page: Page) {
  const offeredBefore = await occurrenceButtons(page).count();
  await page
    .getByRole('button', {name: /создать шаблон|create template/i})
    .first()
    .click();

  const dialog = page.getByRole('dialog');
  await dialog.locator('button[role="combobox"]').first().click();
  await page.getByRole('option').first().click();
  // The form opens with Monday chosen.
  await dialog.getByRole('combobox').filter({hasText: 'Monday'}).click();
  await page.getByRole('option', {name: FREE_WEEKDAY}).click();
  await dialog.getByRole('button', {name: /создать|create/i}).click();

  await expect(page.getByText(/^(template created|шаблон создан)$/i).first()).toBeVisible({timeout: 10000});
  await expect(dialog).toBeHidden();
  await expect.poll(() => occurrenceButtons(page).count()).toBeGreaterThan(offeredBefore);
}

/** Confirms the first occurrence of the list with the dialog's one button. */
async function confirmFirstOccurrence(page: Page) {
  await occurrenceButtons(page).first().click();
  await page
    .getByRole('dialog')
    .getByRole('button', {name: /^(confirm|подтвердить)$/i})
    .click();
}

test.describe.serial('Admin Slot Templates', () => {
  test('Admin can create a template and confirm an occurrence', async ({page}) => {
    await page.goto('/en/admin/slot-templates');
    await createTemplate(page);
    const offered = await occurrenceButtons(page).count();

    await confirmFirstOccurrence(page);

    await expect(page.getByText(/^(slot created|слот создан)$/i).first()).toBeVisible({timeout: 10000});
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(occurrenceButtons(page)).toHaveCount(offered - 1);
  });

  test('Admin sees the overlap text for an occurrence at the time of another slot', async ({page}) => {
    await page.goto('/en/admin/slot-templates');
    // The same day and time as the first template, so its first occurrence overlaps the slot confirmed above.
    await createTemplate(page);

    await confirmFirstOccurrence(page);

    await expect(
      page.getByText(/^(another workout already takes this time|на это время уже запланирована другая тренировка)$/i)
    ).toBeVisible({timeout: 10000});
  });
});
