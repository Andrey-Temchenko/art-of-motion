import {redirect} from 'next/navigation';
import React from 'react';

import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {toast} from 'sonner';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {CLUB_LOCATION} from '@/constants/locations';

import type {CreateSlotInput} from '@/lib/validators/slots';

import {DictionaryProvider} from '@/providers/dictionaryProvider';

import {createSlotAction, editSlotAction} from '@/actions/adminSlots';

import uk from '@/locales/generated/uk.json';

import {SlotForm} from './SlotForm';

import {RedirectCatcher} from '@/testing/RedirectCatcher';

vi.mock('@/actions/adminSlots', () => ({createSlotAction: vi.fn(), editSlotAction: vi.fn()}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

const SLOT_ID = '22222222-2222-4222-8222-222222222222';
const SLOT: CreateSlotInput = {
  workout_type_id: '33333333-3333-4333-8333-333333333333',
  location: CLUB_LOCATION.ALPHA,
  start_time: '2026-07-27T18:00:00',
  end_time: '2026-07-27T19:00:00',
  max_capacity: 10,
  price: 499.5,
  cancellation_deadline_hours: 0,
  slot_template_id: '44444444-4444-4444-8444-444444444444'
};

const onSuccess = vi.fn();

/** Submits a filled-in form with the given capacity: an existing slot when it has an id, a new one otherwise. */
function submit({slotId, capacity}: {slotId?: string; capacity: string}) {
  render(
    <DictionaryProvider dict={uk}>
      <RedirectCatcher>
        <SlotForm workoutTypes={[]} locationOptions={[]} slotId={slotId} initialData={SLOT} onSuccess={onSuccess} />
      </RedirectCatcher>
    </DictionaryProvider>
  );
  fireEvent.change(screen.getByTestId('slot-form-capacity'), {target: {value: capacity}});
  fireEvent.click(screen.getByTestId('slot-form-submit-btn'));
}

describe('SlotForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a slot from the typed values and says it was created', async () => {
    vi.mocked(createSlotAction).mockResolvedValue({success: true, data: undefined});

    submit({capacity: '7'});

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Слот створено'));
    expect(createSlotAction).toHaveBeenCalledWith({...SLOT, max_capacity: 7});
    expect(editSlotAction).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it('saves an existing slot under its id and says it was updated', async () => {
    vi.mocked(editSlotAction).mockResolvedValue({success: true, data: undefined});

    submit({slotId: SLOT_ID, capacity: '7'});

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Слот оновлено'));
    expect(editSlotAction).toHaveBeenCalledWith({slotId: SLOT_ID, slot: {...SLOT, max_capacity: 7}});
    expect(createSlotAction).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it.each([
    {code: 'OVERLAP' as const, text: 'На цей час уже заплановано інше тренування'},
    {
      code: 'CAPACITY_BELOW_BOOKINGS' as const,
      text: 'Місць не може бути менше, ніж підтверджених броней. Спершу скасуйте зайві броні'
    },
    {code: 'NOT_FOUND' as const, text: 'Цього слота вже не існує. Оновіть сторінку'},
    {code: 'VALIDATION' as const, text: 'Дані не прийнято. Перевірте їх і спробуйте ще раз'},
    {code: 'UNEXPECTED' as const, text: 'Щось пішло не так. Спробуйте пізніше'}
  ])('shows the $code text when saving fails, and does not report success', async ({code, text}) => {
    vi.mocked(editSlotAction).mockResolvedValue({success: false, error: code});

    submit({slotId: SLOT_ID, capacity: '7'});

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(text));
    expect(toast.success).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('shows the general message when the action cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(createSlotAction).mockRejectedValue(new Error('network down'));

    submit({capacity: '7'});

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Щось пішло не так. Спробуйте пізніше'));
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('lets the redirect to sign in through without an error message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(editSlotAction).mockImplementation(async () => redirect('/login'));

    submit({slotId: SLOT_ID, capacity: '7'});

    expect(await screen.findByText('redirected')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
