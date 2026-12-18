import type {Page} from '@playwright/test';
import {expect, test} from '@playwright/test';

import {FIRST_VISIT, registerNewClient} from './helpers';

// Every test registers its own client and has their bookings to itself.
test.use({storageState: {cookies: [], origins: []}, locale: 'en-US'});

// The workouts of the seeded slots these tests use (supabase/seed.sql). Each is on the week's schedule once.
const FREE_SLOT = 'MFR';
const FULL_SLOT = 'Stretching';
const SLOT_PAST_DEADLINE = 'TRX';

/** The card of the slot with this workout, on the schedule or in "My bookings". */
function slotCard(page: Page, workout: string) {
  return page.getByTestId('booking-card').filter({has: page.getByRole('heading', {name: workout, exact: true})});
}

/** Books the slot on the schedule, which is open, and waits until it says so. */
async function bookOnSchedule(page: Page, workout: string) {
  const slot = slotCard(page, workout);
  await slot.getByRole('button', {name: 'Book Now'}).click();
  // The first booking compiles the action.
  await expect(slot.getByRole('button', {name: 'Booked'})).toBeDisabled(FIRST_VISIT);
}

test.describe('A client', () => {
  test('books a slot, cancels the booking and books the slot again', async ({page}) => {
    await registerNewClient(page);
    const booking = slotCard(page, FREE_SLOT);
    const upcoming = page.getByTestId('upcoming-bookings').locator(booking);
    const history = page.getByTestId('booking-history').locator(booking);

    await bookOnSchedule(page, FREE_SLOT);
    await page.goto('/en/dashboard/my-bookings');
    await expect(upcoming).toBeVisible();
    await expect(history).toBeHidden();

    await upcoming.getByRole('button', {name: 'Cancel Booking'}).click();
    await page.getByRole('alertdialog').getByRole('button', {name: 'Cancel', exact: true}).click();
    await expect(history.getByText('You cancelled this booking')).toBeVisible(FIRST_VISIT);
    await expect(upcoming).toBeHidden();

    await page.goto('/en/dashboard/schedule');
    await bookOnSchedule(page, FREE_SLOT);
    await page.goto('/en/dashboard/my-bookings');
    await expect(upcoming.getByRole('button', {name: 'Cancel Booking'})).toBeVisible();
    await expect(history).toBeHidden();
  });

  test('sees a full slot as full and cannot book it', async ({page}) => {
    await registerNewClient(page);
    const slot = slotCard(page, FULL_SLOT);

    await expect(slot.getByText('1 / 1 spots')).toBeVisible();
    await expect(slot.getByRole('button', {name: 'Full'})).toBeDisabled();
    await expect(slot.getByRole('button', {name: 'Book Now'})).toBeHidden();
  });

  test('is warned before booking past the cancellation deadline, and cannot cancel after it', async ({page}) => {
    await registerNewClient(page);
    await expect(slotCard(page, FREE_SLOT)).toBeVisible();
    await expect(slotCard(page, FREE_SLOT).getByText(/not be able to cancel/)).toBeHidden();
    await expect(
      slotCard(page, SLOT_PAST_DEADLINE).getByText(
        'You will not be able to cancel this booking: the cancellation deadline has passed'
      )
    ).toBeVisible();

    await bookOnSchedule(page, SLOT_PAST_DEADLINE);

    await page.goto('/en/dashboard/my-bookings');
    const booking = page.getByTestId('upcoming-bookings').locator(slotCard(page, SLOT_PAST_DEADLINE));
    await expect(
      booking.getByText('Can no longer be cancelled: cancellation closes 24h before the start')
    ).toBeVisible();
    await expect(booking.getByRole('button')).toHaveCount(0);
  });
});
