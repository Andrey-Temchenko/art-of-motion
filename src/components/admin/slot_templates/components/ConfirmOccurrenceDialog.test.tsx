import React from 'react';

import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {expect, it, vi} from 'vitest';

import {CLUB_LOCATION} from '@/constants/locations';

import {DictionaryProvider} from '@/providers/dictionaryProvider';

import {createSlotAction} from '@/actions/adminSlots';

import uk from '@/locales/generated/uk.json';

import {ConfirmOccurrenceDialog} from './ConfirmOccurrenceDialog';

vi.mock('@/actions/adminSlots', () => ({createSlotAction: vi.fn(), editSlotAction: vi.fn()}));

// The tests run in America/New_York, where this occurrence is still on the day before.
it("shows the template's Kyiv day and time, and creates the slot at that time from that template", async () => {
  vi.mocked(createSlotAction).mockResolvedValue({success: true, data: undefined});
  const templateId = '44444444-4444-4444-8444-444444444444';
  const workoutTypeId = '33333333-3333-4333-8333-333333333333';

  render(
    <DictionaryProvider dict={uk}>
      <ConfirmOccurrenceDialog
        occurrence={{
          templateId,
          occurrenceDate: '2026-08-05',
          startUtc: '2026-08-05T03:20:00.000Z',
          endUtc: '2026-08-05T04:50:00.000Z',
          workout_type_id: workoutTypeId,
          workout_title_key: 'mfr',
          location: CLUB_LOCATION.ALPHA,
          max_capacity: 10,
          price: 500,
          duration_minutes: 90,
          cancellation_deadline_hours: 12,
          start_time_local: '06:20:00'
        }}
        workoutTypes={[]}
        locationOptions={[]}
      />
    </DictionaryProvider>
  );
  fireEvent.click(screen.getByRole('button'));
  expect(await screen.findByText('05.08.2026 - 06:20')).toBeInTheDocument();
  fireEvent.click(screen.getByTestId('slot-form-submit-btn'));

  await waitFor(() =>
    expect(createSlotAction).toHaveBeenCalledWith({
      workout_type_id: workoutTypeId,
      location: CLUB_LOCATION.ALPHA,
      kyiv_start: '2026-08-05T06:20',
      duration_minutes: 90,
      max_capacity: 10,
      price: 500,
      cancellation_deadline_hours: 12,
      slot_template_id: templateId
    })
  );
});
