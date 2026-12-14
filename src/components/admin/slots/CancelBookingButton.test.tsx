import React from 'react';

import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {toast} from 'sonner';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';

import {DictionaryProvider} from '@/providers/dictionaryProvider';

import {cancelBookingAction} from '@/actions/adminSlots';

import uk from '@/locales/generated/uk.json';

import {CancelBookingButton} from './CancelBookingButton';

vi.mock('@/actions/adminSlots', () => ({cancelBookingAction: vi.fn()}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

const BOOKING_ID = '22222222-2222-4222-8222-222222222222';

async function cancel() {
  render(
    <DictionaryProvider dict={uk}>
      <CancelBookingButton bookingId={BOOKING_ID} />
    </DictionaryProvider>
  );
  fireEvent.click(screen.getByRole('button', {name: 'Скасувати'}));
  fireEvent.click(await screen.findByRole('button', {name: 'Так, скасувати'}));
}

describe('CancelBookingButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    {outcome: BOOKING_OUTCOME.CANCELLED, text: 'Бронь клієнта скасовано'},
    {outcome: BOOKING_OUTCOME.ALREADY_CANCELLED, text: 'Цю бронь уже скасовано'}
  ])('tells the admin the booking was $outcome, and closes the dialog', async ({outcome, text}) => {
    vi.mocked(cancelBookingAction).mockResolvedValue({success: true, data: outcome});

    await cancel();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(text));
    expect(cancelBookingAction).toHaveBeenCalledWith({bookingId: BOOKING_ID});
    await waitFor(() => expect(screen.queryByRole('button', {name: 'Так, скасувати'})).not.toBeInTheDocument());
  });

  it.each([
    {code: BOOKING_OUTCOME.STARTED, text: 'Тренування вже почалося, бронь не можна скасувати'},
    {code: BOOKING_OUTCOME.NOT_FOUND, text: 'Бронь не знайдено'},
    {code: 'VALIDATION' as const, text: 'Дані не прийнято. Перевірте їх і спробуйте ще раз'},
    {code: 'UNEXPECTED' as const, text: 'Щось пішло не так. Спробуйте пізніше'}
  ])('tells the admin why the cancellation failed with $code, and keeps the dialog open', async ({code, text}) => {
    vi.mocked(cancelBookingAction).mockResolvedValue({success: false, error: code});

    await cancel();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(text));
    expect(toast.success).not.toHaveBeenCalled();
    expect(await screen.findByRole('button', {name: 'Так, скасувати'})).toBeInTheDocument();
  });

  it('shows the general message when the action cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(cancelBookingAction).mockRejectedValue(new Error('network down'));

    await cancel();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Щось пішло не так. Спробуйте пізніше'));
  });
});
