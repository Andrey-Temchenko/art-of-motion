import {test, expect} from '@playwright/test';

test.describe('My Bookings', () => {
  test.use({storageState: 'playwright/.auth/user.json'});

  test('displays upcoming and history tabs', async ({page}) => {
    await page.goto('/dashboard/my-bookings');

    // Check headings using data-testid
    await expect(page.getByTestId('my-bookings-title')).toBeVisible();
    await expect(page.getByTestId('tab-upcoming')).toBeVisible();
    await expect(page.getByTestId('tab-history')).toBeVisible();
  });
});
