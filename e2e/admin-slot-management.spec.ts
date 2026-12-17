import {test, expect} from '@playwright/test';

// Use the admin authentication state for the entire test file
test.use({storageState: 'playwright/.auth/admin.json'});

test.describe.serial('Admin Slot Management', () => {
  // Scenario 1: Cancel Slot
  test('Admin can cancel a slot with existing bookings', async ({page, browser}) => {
    // The slot we added for this test in seed.sql:
    const slotId = 'aaaa0000-0000-0000-0000-000000000004';

    // Admin cancels the slot
    await page.goto(`/admin/slots/${slotId}`);

    // Ensure we are on the slot details page
    await expect(page.getByTestId('edit-slot-btn')).toBeVisible();

    const cancelBtn = page.getByTestId('cancel-slot-btn');
    await expect(cancelBtn).toBeVisible();
    await cancelBtn.click();

    const confirmBtn = page.getByTestId('cancel-dialog-confirm-btn');
    await expect(confirmBtn).toBeVisible();
    await confirmBtn.click();

    // The cancel & edit buttons should disappear after the slot is cancelled
    await expect(cancelBtn).not.toBeVisible();
    await expect(page.getByTestId('edit-slot-btn')).not.toBeVisible();

    // The admin reads whom to warn, and still does after a reload
    const lostPlaces = page.getByTestId('lost-places');
    await expect(lostPlaces.getByRole('heading')).toHaveText(/: 1$/);
    await page.reload();
    await expect(lostPlaces.getByRole('heading')).toHaveText(/: 1$/);
    await expect(lostPlaces.getByRole('listitem')).toHaveText(/Test User.*user@test\.com/);
    await expect(lostPlaces.getByRole('button')).toBeVisible();

    // Now verify the client reads that the studio cancelled the workout
    const userContext = await browser.newContext({storageState: 'playwright/.auth/user.json'});
    const userPage = await userContext.newPage();

    await userPage.goto('/dashboard/my-bookings');

    // Navigate to history tab where cancelled bookings appear
    await userPage.getByTestId('tab-history').click();

    // It is the client's only cancelled booking, so the text belongs to it.
    await expect(
      userPage.getByText(/^(Студия отменила тренировку|Студія скасувала тренування|The studio cancelled the workout)$/)
    ).toBeVisible({timeout: 10000});

    await userContext.close();
  });

  // Scenario 2: Edit Slot Time
  test('Admin receives warning when editing time of a booked slot', async ({page}) => {
    // The slot we added for this test in seed.sql:
    const slotId = 'aaaa0000-0000-0000-0000-000000000005';

    await page.goto(`/admin/slots/${slotId}`);

    const editBtn = page.getByTestId('edit-slot-btn');
    await expect(editBtn).toBeVisible();
    await editBtn.click();

    // The edit dialog should open and display the warnings
    await expect(page.getByTestId('edit-dialog-title')).toBeVisible();
    await expect(page.getByTestId('edit-dialog-time-warning')).toBeVisible();
    await expect(page.getByTestId('edit-dialog-price-warning')).toBeVisible();
    await expect(page.getByTestId('edit-dialog-deadline-warning')).toBeVisible();

    // Submit without changes - should succeed
    const submitBtn = page.getByTestId('slot-form-submit-btn');
    await submitBtn.click();

    // Dialog should close
    await expect(page.getByTestId('edit-dialog-title')).not.toBeVisible();
  });

  // Scenario 3: Edit Capacity Constraint
  test('Admin cannot reduce capacity below confirmed bookings', async ({page}) => {
    // The slot we added for this test in seed.sql:
    const slotId = 'aaaa0000-0000-0000-0000-000000000006';

    await page.goto(`/admin/slots/${slotId}`);

    const editBtn = page.getByTestId('edit-slot-btn');
    await expect(editBtn).toBeVisible();
    await editBtn.click();

    await expect(page.getByTestId('edit-dialog-title')).toBeVisible();

    const capacityInput = page.getByTestId('slot-form-capacity');
    await capacityInput.fill('1'); // Currently has 2 bookings

    const submitBtn = page.getByTestId('slot-form-submit-btn');
    await submitBtn.click();

    // Toast error should appear
    await expect(page.getByText(/(capacity cannot be lower than|мест не может быть меньше)/i)).toBeVisible({
      timeout: 10000
    });
  });

  // Scenario 4: Edit from another time zone
  test('Admin in New York changes the capacity and the slot keeps its start', async ({browser}) => {
    // Scenario 2 leaves this slot as it was seeded:
    const slotId = 'aaaa0000-0000-0000-0000-000000000005';
    const context = await browser.newContext({
      storageState: 'playwright/.auth/admin.json',
      timezoneId: 'America/New_York'
    });
    const page = await context.newPage();

    await page.goto(`/admin/slots/${slotId}`);
    const start = page.getByTestId('slot-start');
    const startBefore = await start.innerText();

    await page.getByTestId('edit-slot-btn').click();
    await page.getByTestId('slot-form-capacity').fill('7');
    await page.getByTestId('slot-form-submit-btn').click();
    await expect(page.getByTestId('edit-dialog-title')).not.toBeVisible();

    await page.reload();
    await expect(page.getByText('1 / 7')).toBeVisible();
    await expect(start).toHaveText(startBefore);

    await context.close();
  });

  // Scenario 5: Cancelled slot does not show edit/cancel buttons
  test('Cancelled slot hides edit and cancel buttons', async ({page}) => {
    // This slot was cancelled by Scenario 1 above
    const cancelledSlotId = 'aaaa0000-0000-0000-0000-000000000004';

    await page.goto(`/admin/slots/${cancelledSlotId}`);

    // The edit and cancel buttons should not be visible for a cancelled slot
    await expect(page.getByTestId('edit-slot-btn')).not.toBeVisible();
    await expect(page.getByTestId('cancel-slot-btn')).not.toBeVisible();
  });

  // Scenario 6: Started slot can be corrected, but not cancelled or moved
  test('Started slot shows only the edit button, and its start is read-only', async ({page}) => {
    // The completed slot from seed.sql, two days ago:
    await page.goto('/admin/slots/aaaa0000-0000-0000-0000-000000000001');

    const editBtn = page.getByTestId('edit-slot-btn');
    await expect(editBtn).toBeVisible();
    await expect(page.getByTestId('cancel-slot-btn')).not.toBeVisible();

    await editBtn.click();
    await expect(page.getByTestId('slot-form-fixed-start')).not.toBeEditable();
    await expect(page.getByTestId('slot-form-date')).not.toBeVisible();

    await page.getByTestId('slot-form-capacity').fill('9');
    await page.getByTestId('slot-form-submit-btn').click();
    await expect(page.getByTestId('edit-dialog-title')).not.toBeVisible();
    await expect(page.getByText(/ \/ 9$/)).toBeVisible();
  });
});
