import {redirect} from 'next/navigation';
import React from 'react';

import {fireEvent, screen, waitFor} from '@testing-library/react';
import {toast} from 'sonner';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {DAY_OF_WEEK} from '@/constants/dayOfWeek';
import {CLUB_LOCATION} from '@/constants/locations';

import type {SlotTemplateInput} from '@/lib/validators/slotTemplates';

import {createSlotTemplateAction, updateSlotTemplateAction} from '@/actions/adminSlotTemplates';

import {TemplateForm} from './TemplateForm';

import {RedirectCatcher} from '@/testing/RedirectCatcher';
import {renderWithDictionary} from '@/testing/renderWithDictionary';

vi.mock('@/actions/adminSlotTemplates', () => ({
  createSlotTemplateAction: vi.fn(),
  updateSlotTemplateAction: vi.fn()
}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

const TEMPLATE_ID = '22222222-2222-4222-8222-222222222222';
const TEMPLATE: SlotTemplateInput = {
  workout_type_id: '33333333-3333-4333-8333-333333333333',
  location: CLUB_LOCATION.ALPHA,
  day_of_week: DAY_OF_WEEK.MONDAY,
  start_time_local: '18:00',
  duration_minutes: 60,
  max_capacity: 10,
  price: 500,
  cancellation_deadline_hours: 24,
  recurrence_start_date: '2026-07-27',
  recurrence_end_date: null
};

const onSuccess = vi.fn();

const WORKOUT_TYPES = [{id: TEMPLATE.workout_type_id, title: 'mfr', duration_minutes: 45, default_price: 300}];

/** Shows the form of an existing template when it has an id, of a new one otherwise. */
function renderForm({templateId, template}: {templateId?: string; template?: SlotTemplateInput} = {}) {
  renderWithDictionary(
    <RedirectCatcher>
      <TemplateForm
        workoutTypes={WORKOUT_TYPES}
        locationOptions={[]}
        templateId={templateId}
        initialData={template}
        onSuccess={onSuccess}
      />
    </RedirectCatcher>
  );
}

/** Submits a filled-in form: an existing template when it has an id, a new one otherwise. */
function submit(templateId?: string) {
  renderForm({templateId, template: TEMPLATE});
  fireEvent.click(screen.getByRole('button', {name: templateId ? 'Save' : 'Create Template'}));
}

/** The button that shows a date of the period and opens its calendar. */
const START_DATE = /^Start Date/;
const END_DATE = /^End Date/;

async function pickWorkout() {
  fireEvent.click(screen.getAllByRole('combobox')[0]);
  const option = await screen.findByRole('option', {name: 'MFR'});
  // The select takes a click only on the option under the pointer.
  fireEvent.mouseMove(option);
  await waitFor(() => expect(option).toHaveAttribute('data-highlighted'));
  fireEvent.click(option);
}

/** Opens a date's calendar and picks the day with that name. */
async function pickDay(date: RegExp, day: RegExp) {
  fireEvent.click(screen.getByRole('button', {name: date}));
  await screen.findByRole('button', {name: day});
  // Looked up again: the calendar redraws its days while it opens.
  fireEvent.click(screen.getByRole('button', {name: day}));
  // Only one calendar is open at a time.
  fireEvent.click(screen.getByRole('button', {name: date}));
  await waitFor(() => expect(screen.queryByRole('grid')).not.toBeInTheDocument());
}

describe('TemplateForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // The tests run in America/New_York, where each of these dates read as a moment is the day before.
  describe('the dates of the period', () => {
    /** July 30th in Kyiv; in UTC and in New York it is still the 29th. */
    const NOW = new Date('2026-07-29T22:00:00Z');

    it('starts a new template from today in Kyiv', async () => {
      vi.useFakeTimers({toFake: ['Date'], now: NOW});
      vi.mocked(createSlotTemplateAction).mockResolvedValue({success: true, data: undefined});
      renderForm();
      expect(screen.getByRole('button', {name: START_DATE})).toHaveTextContent('July 30th, 2026');

      await pickWorkout();
      fireEvent.click(screen.getByRole('button', {name: 'Create Template'}));

      await waitFor(() =>
        expect(createSlotTemplateAction).toHaveBeenCalledWith(
          expect.objectContaining({recurrence_start_date: '2026-07-30', recurrence_end_date: null})
        )
      );
    });

    it('marks today in Kyiv in the calendar', async () => {
      vi.useFakeTimers({toFake: ['Date'], now: NOW});
      renderForm();

      fireEvent.click(screen.getByRole('button', {name: START_DATE}));

      expect(await screen.findByRole('button', {name: /^Today,/})).toHaveAccessibleName(/July 30th, 2026/);
    });

    it('sends the dates the admin picks', async () => {
      vi.useFakeTimers({toFake: ['Date'], now: NOW});
      vi.mocked(createSlotTemplateAction).mockResolvedValue({success: true, data: undefined});
      renderForm();
      await pickWorkout();

      await pickDay(START_DATE, /July 1st, 2026/);
      fireEvent.click(screen.getByLabelText('Indefinite'));
      await pickDay(END_DATE, /July 31st, 2026/);

      expect(screen.getByRole('button', {name: START_DATE})).toHaveTextContent('July 1st, 2026');
      expect(screen.getByRole('button', {name: END_DATE})).toHaveTextContent('July 31st, 2026');
      fireEvent.click(screen.getByRole('button', {name: 'Create Template'}));
      await waitFor(() =>
        expect(createSlotTemplateAction).toHaveBeenCalledWith(
          expect.objectContaining({recurrence_start_date: '2026-07-01', recurrence_end_date: '2026-07-31'})
        )
      );
    });

    it('shows the dates of an existing template as they are stored and sends them back unchanged', async () => {
      vi.mocked(updateSlotTemplateAction).mockResolvedValue({success: true, data: undefined});
      const template = {...TEMPLATE, recurrence_start_date: '2026-08-01', recurrence_end_date: '2027-01-01'};
      renderForm({templateId: TEMPLATE_ID, template});

      expect(screen.getByRole('button', {name: START_DATE})).toHaveTextContent('August 1st, 2026');
      expect(screen.getByRole('button', {name: END_DATE})).toHaveTextContent('January 1st, 2027');
      fireEvent.click(screen.getByRole('button', {name: 'Save'}));
      await waitFor(() => expect(updateSlotTemplateAction).toHaveBeenCalledWith({templateId: TEMPLATE_ID, template}));
    });

    it('keeps the picked end date when the admin makes the template indefinite and changes their mind', async () => {
      vi.mocked(updateSlotTemplateAction).mockResolvedValue({success: true, data: undefined});
      const template = {...TEMPLATE, recurrence_end_date: '2027-01-01'};
      renderForm({templateId: TEMPLATE_ID, template});

      fireEvent.click(screen.getByLabelText('Indefinite'));
      expect(screen.queryByRole('button', {name: END_DATE})).not.toBeInTheDocument();
      fireEvent.click(screen.getByLabelText('Indefinite'));

      expect(screen.getByRole('button', {name: END_DATE})).toHaveTextContent('January 1st, 2027');
      fireEvent.click(screen.getByRole('button', {name: 'Save'}));
      await waitFor(() => expect(updateSlotTemplateAction).toHaveBeenCalledWith({templateId: TEMPLATE_ID, template}));
    });
  });

  it('names the workouts in the list, and the chosen one', async () => {
    renderForm();

    await pickWorkout();

    await waitFor(() => expect(screen.getAllByRole('combobox')[0]).toHaveTextContent('MFR'));
  });

  it('creates a template from the typed values and says it was created', async () => {
    vi.mocked(createSlotTemplateAction).mockResolvedValue({success: true, data: undefined});

    submit();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Template created'));
    expect(createSlotTemplateAction).toHaveBeenCalledWith(TEMPLATE);
    expect(updateSlotTemplateAction).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it('saves an existing template under its id and says it was updated', async () => {
    vi.mocked(updateSlotTemplateAction).mockResolvedValue({success: true, data: undefined});

    submit(TEMPLATE_ID);

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Template updated'));
    expect(updateSlotTemplateAction).toHaveBeenCalledWith({templateId: TEMPLATE_ID, template: TEMPLATE});
    expect(createSlotTemplateAction).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it.each([
    {code: 'VALIDATION' as const, text: 'The data was not accepted. Check it and try again'},
    {code: 'UNEXPECTED' as const, text: 'Something went wrong. Please try again later'}
  ])('shows the $code text when saving fails, and does not report success', async ({code, text}) => {
    vi.mocked(updateSlotTemplateAction).mockResolvedValue({success: false, error: code});

    submit(TEMPLATE_ID);

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(text));
    expect(toast.success).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('shows the general message when the action cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(createSlotTemplateAction).mockRejectedValue(new Error('network down'));

    submit();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something went wrong. Please try again later'));
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('lets the redirect to sign in through without an error message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(updateSlotTemplateAction).mockImplementation(async () => redirect('/login'));

    submit(TEMPLATE_ID);

    expect(await screen.findByText('redirected')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
