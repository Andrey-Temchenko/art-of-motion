import {redirect} from 'next/navigation';
import React from 'react';

import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {toast} from 'sonner';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {DictionaryProvider} from '@/providers/dictionaryProvider';

import {cancelSlotAction} from '@/actions/adminSlots';

import uk from '@/locales/generated/uk.json';

import {CancelSlotButton} from './CancelSlotButton';

import {RedirectCatcher} from '@/testing/RedirectCatcher';

vi.mock('@/actions/adminSlots', () => ({cancelSlotAction: vi.fn()}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

const SLOT_ID = '22222222-2222-4222-8222-222222222222';

async function cancel() {
  render(
    <DictionaryProvider dict={uk}>
      <RedirectCatcher>
        <CancelSlotButton slotId={SLOT_ID} />
      </RedirectCatcher>
    </DictionaryProvider>
  );
  fireEvent.click(screen.getByTestId('cancel-slot-btn'));
  fireEvent.click(await screen.findByRole('button', {name: 'Так, скасувати слот'}));
}

describe('CancelSlotButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('cancels the slot, tells the admin its bookings went with it, and closes the dialog', async () => {
    vi.mocked(cancelSlotAction).mockResolvedValue({success: true, data: undefined});

    await cancel();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Слот і всі броні на нього скасовано'));
    expect(cancelSlotAction).toHaveBeenCalledWith({slotId: SLOT_ID});
    await waitFor(() => expect(screen.queryByRole('button', {name: 'Так, скасувати слот'})).not.toBeInTheDocument());
  });

  it.each([
    {code: 'NOT_FOUND' as const, text: 'Цього слоту вже не існує. Оновіть сторінку'},
    {code: 'STARTED' as const, text: 'Тренування вже почалося, слот не можна скасувати'},
    {code: 'VALIDATION' as const, text: 'Дані не прийнято. Перевірте їх і спробуйте ще раз'},
    {code: 'UNEXPECTED' as const, text: 'Щось пішло не так. Спробуйте пізніше'}
  ])('tells the admin why the cancellation failed with $code, and keeps the dialog open', async ({code, text}) => {
    vi.mocked(cancelSlotAction).mockResolvedValue({success: false, error: code});

    await cancel();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(text));
    expect(toast.success).not.toHaveBeenCalled();
    expect(await screen.findByRole('button', {name: 'Так, скасувати слот'})).toBeInTheDocument();
  });

  it('shows the general message when the action cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(cancelSlotAction).mockRejectedValue(new Error('network down'));

    await cancel();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Щось пішло не так. Спробуйте пізніше'));
  });

  it('lets the redirect to sign in through without an error message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(cancelSlotAction).mockImplementation(async () => redirect('/login'));

    await cancel();

    expect(await screen.findByText('redirected')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
