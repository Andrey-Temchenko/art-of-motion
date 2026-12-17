import {redirect} from 'next/navigation';
import React from 'react';

import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {toast} from 'sonner';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {DictionaryProvider} from '@/providers/dictionaryProvider';

import {cancelSlotAction} from '@/actions/adminSlots';

import en from '@/locales/generated/en.json';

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
    <DictionaryProvider dict={en}>
      <RedirectCatcher>
        <CancelSlotButton slotId={SLOT_ID} />
      </RedirectCatcher>
    </DictionaryProvider>
  );
  fireEvent.click(screen.getByTestId('cancel-slot-btn'));
  fireEvent.click(await screen.findByRole('button', {name: 'Yes, cancel slot'}));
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

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('The slot and every booking on it are cancelled'));
    expect(cancelSlotAction).toHaveBeenCalledWith({slotId: SLOT_ID});
    await waitFor(() => expect(screen.queryByRole('button', {name: 'Yes, cancel slot'})).not.toBeInTheDocument());
  });

  it.each([
    {code: 'NOT_FOUND' as const, text: 'This slot no longer exists. Please refresh the page'},
    {code: 'STARTED' as const, text: 'The workout has already started, so the slot cannot be cancelled'},
    {code: 'VALIDATION' as const, text: 'The data was not accepted. Check it and try again'},
    {code: 'UNEXPECTED' as const, text: 'Something went wrong. Please try again later'}
  ])('tells the admin why the cancellation failed with $code, and keeps the dialog open', async ({code, text}) => {
    vi.mocked(cancelSlotAction).mockResolvedValue({success: false, error: code});

    await cancel();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(text));
    expect(toast.success).not.toHaveBeenCalled();
    expect(await screen.findByRole('button', {name: 'Yes, cancel slot'})).toBeInTheDocument();
  });

  it('shows the general message when the action cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(cancelSlotAction).mockRejectedValue(new Error('network down'));

    await cancel();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something went wrong. Please try again later'));
  });

  it('lets the redirect to sign in through without an error message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(cancelSlotAction).mockImplementation(async () => redirect('/login'));

    await cancel();

    expect(await screen.findByText('redirected')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
