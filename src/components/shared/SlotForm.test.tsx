import {redirect} from 'next/navigation';
import React from 'react';

import {fireEvent, screen, waitFor} from '@testing-library/react';
import {toast} from 'sonner';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {CLUB_LOCATION} from '@/constants/locations';

import type {CreateSlotInput} from '@/lib/validators/slots';

import {createSlotAction, editSlotAction} from '@/actions/adminSlots';

import {SlotForm} from './SlotForm';

import {RedirectCatcher} from '@/testing/RedirectCatcher';
import {renderWithDictionary} from '@/testing/renderWithDictionary';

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
  kyiv_start: '2026-07-27T18:00',
  duration_minutes: 90,
  max_capacity: 10,
  price: 499.5,
  cancellation_deadline_hours: 0
};

const WORKOUT_TYPES = [{id: SLOT.workout_type_id, title: 'mfr', duration_minutes: 45, default_price: 300}];

const onSuccess = vi.fn();

/** Picks an option of a select the way a person does. */
async function pick(testId: string, option: string) {
  fireEvent.click(screen.getByTestId(testId));
  const item = await screen.findByRole('option', {name: option});
  // The select takes a click only on the option under the pointer.
  fireEvent.mouseMove(item);
  await waitFor(() => expect(item).toHaveAttribute('data-highlighted'));
  fireEvent.click(item);
}

function renderForm({slotId, slot}: {slotId?: string; slot?: CreateSlotInput}) {
  renderWithDictionary(
    <RedirectCatcher>
      <SlotForm
        workoutTypes={WORKOUT_TYPES}
        locationOptions={[]}
        slotId={slotId}
        initialData={slot}
        onSuccess={onSuccess}
      />
    </RedirectCatcher>
  );
}

/** Submits a filled-in form with the given capacity: an existing slot when it has an id, a new one otherwise. */
function submit({slotId, slot = SLOT, capacity}: {slotId?: string; slot?: CreateSlotInput; capacity: string}) {
  renderForm({slotId, slot});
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

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Slot created'));
    expect(createSlotAction).toHaveBeenCalledWith({...SLOT, max_capacity: 7});
    expect(editSlotAction).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it('saves an existing slot under its id and says it was updated', async () => {
    vi.mocked(editSlotAction).mockResolvedValue({success: true, data: undefined});

    submit({slotId: SLOT_ID, capacity: '7'});

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Slot updated'));
    expect(editSlotAction).toHaveBeenCalledWith({slotId: SLOT_ID, slot: {...SLOT, max_capacity: 7}});
    expect(createSlotAction).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  // These tests run in America/New_York, where each of these starts is another hour and often another day.
  it.each([
    {what: 'an evening start', kyiv_start: '2026-07-27T18:00', date: 'July 27th, 2026', hour: '18', minute: '00'},
    {what: 'a start at midnight', kyiv_start: '2027-01-01T00:00', date: 'January 1st, 2027', hour: '00', minute: '00'},
    {
      what: 'a start off the quarter of an hour',
      kyiv_start: '2026-07-27T18:07',
      date: 'July 27th, 2026',
      hour: '18',
      minute: '07'
    },
    {
      what: 'a start at a time New York skips',
      kyiv_start: '2026-03-08T02:30',
      date: 'March 8th, 2026',
      hour: '02',
      minute: '30'
    }
  ])('shows $what of an existing slot in Kyiv time and sends it back unchanged', async testCase => {
    const {kyiv_start, date, hour, minute} = testCase;
    vi.mocked(editSlotAction).mockResolvedValue({success: true, data: undefined});
    const slot = {...SLOT, kyiv_start};

    submit({slotId: SLOT_ID, slot, capacity: '7'});

    expect(screen.getByTestId('slot-form-date')).toHaveTextContent(date);
    expect(screen.getByTestId('slot-form-hour')).toHaveTextContent(hour);
    expect(screen.getByTestId('slot-form-minute')).toHaveTextContent(minute);
    expect(screen.getByLabelText('Duration (minutes)')).toHaveValue(90);
    await waitFor(() =>
      expect(editSlotAction).toHaveBeenCalledWith({slotId: SLOT_ID, slot: {...slot, max_capacity: 7}})
    );
  });

  it('sends the new Kyiv start and duration when the admin moves an existing slot', async () => {
    vi.mocked(editSlotAction).mockResolvedValue({success: true, data: undefined});
    renderForm({slotId: SLOT_ID, slot: {...SLOT, kyiv_start: '2026-07-27T18:07'}});

    fireEvent.click(screen.getByTestId('slot-form-date'));
    fireEvent.click(await screen.findByRole('button', {name: /July 31st, 2026/}));
    await pick('slot-form-hour', '23');
    await pick('slot-form-minute', '45');
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), {target: {value: '30'}});
    fireEvent.click(screen.getByTestId('slot-form-submit-btn'));

    await waitFor(() =>
      expect(editSlotAction).toHaveBeenCalledWith({
        slotId: SLOT_ID,
        slot: {...SLOT, kyiv_start: '2026-07-31T23:45', duration_minutes: 30}
      })
    );
  });

  it('names the workouts in the list, and the chosen one', async () => {
    renderForm({});

    await pick('slot-form-workout-type', 'MFR');

    await waitFor(() => expect(screen.getByTestId('slot-form-workout-type')).toHaveTextContent('MFR'));
  });

  it("takes a new slot's duration from its workout type", async () => {
    renderForm({});

    await pick('slot-form-workout-type', 'MFR');

    expect(screen.getByLabelText('Duration (minutes)')).toHaveValue(45);
  });

  it('offers a deadline of 24 hours for a new slot and sends it', async () => {
    vi.mocked(createSlotAction).mockResolvedValue({success: true, data: undefined});
    renderForm({});
    expect(screen.getByLabelText('Cancellation Deadline (hours)')).toHaveValue(24);

    fireEvent.click(screen.getByTestId('slot-form-date'));
    fireEvent.click(await screen.findByRole('button', {name: /15th/}));
    await pick('slot-form-workout-type', 'MFR');
    fireEvent.click(screen.getByTestId('slot-form-submit-btn'));

    await waitFor(() =>
      expect(createSlotAction).toHaveBeenCalledWith(expect.objectContaining({cancellation_deadline_hours: 24}))
    );
  });

  it("shows an existing slot's deadline and sends the one the admin typed", async () => {
    vi.mocked(editSlotAction).mockResolvedValue({success: true, data: undefined});
    renderForm({slotId: SLOT_ID, slot: {...SLOT, cancellation_deadline_hours: 12}});
    const deadline = screen.getByLabelText('Cancellation Deadline (hours)');
    expect(deadline).toHaveValue(12);

    fireEvent.change(deadline, {target: {value: '0'}});
    fireEvent.click(screen.getByTestId('slot-form-submit-btn'));

    await waitFor(() =>
      expect(editSlotAction).toHaveBeenCalledWith({slotId: SLOT_ID, slot: {...SLOT, cancellation_deadline_hours: 0}})
    );
  });

  it.each(['', '-1', '1.5'])('does not save a slot with the deadline "%s" and says why', async deadline => {
    renderForm({slotId: SLOT_ID, slot: SLOT});

    fireEvent.change(screen.getByLabelText('Cancellation Deadline (hours)'), {target: {value: deadline}});
    // Submitted directly, as for the duration above.
    fireEvent.submit(screen.getByTestId('slot-form-submit-btn'));

    expect(await screen.findByText('Enter a whole number of hours, at least 0')).toBeInTheDocument();
    expect(editSlotAction).not.toHaveBeenCalled();
  });

  it('does not send a new slot until the admin picks its date', async () => {
    renderForm({});
    await pick('slot-form-workout-type', 'MFR');
    await pick('slot-form-hour', '20');

    fireEvent.click(screen.getByTestId('slot-form-submit-btn'));

    expect(await screen.findByText('Pick the workout date')).toBeInTheDocument();
    expect(createSlotAction).not.toHaveBeenCalled();
  });

  it.each(['', '0', '45.5'])('does not save a slot with the duration "%s" and says why', async duration => {
    renderForm({slotId: SLOT_ID, slot: SLOT});

    fireEvent.change(screen.getByLabelText('Duration (minutes)'), {target: {value: duration}});
    // Submitted directly: the browser's own check of the number would stop the click first.
    fireEvent.submit(screen.getByTestId('slot-form-submit-btn'));

    expect(await screen.findByText('Enter a whole number of minutes, at least 1')).toBeInTheDocument();
    expect(editSlotAction).not.toHaveBeenCalled();
  });

  it.each([
    {code: 'OVERLAP' as const, text: 'Another workout already takes this time'},
    {
      code: 'CAPACITY_BELOW_BOOKINGS' as const,
      text: 'Capacity cannot be lower than the number of confirmed bookings. Cancel some bookings first'
    },
    {code: 'NOT_FOUND' as const, text: 'This slot no longer exists. Please refresh the page'},
    {code: 'STARTED' as const, text: 'The workout has already started, so its start cannot be changed'},
    {code: 'SLOT_CANCELLED' as const, text: 'This slot is cancelled and can no longer be changed'},
    {code: 'VALIDATION' as const, text: 'The data was not accepted. Check it and try again'},
    {code: 'UNEXPECTED' as const, text: 'Something went wrong. Please try again later'}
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

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something went wrong. Please try again later'));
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
