import {redirect} from 'next/navigation';
import React from 'react';

import {fireEvent, screen, waitFor, within} from '@testing-library/react';
import {toast} from 'sonner';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {DAY_OF_WEEK} from '@/constants/dayOfWeek';
import {CLUB_LOCATION} from '@/constants/locations';

import type {ProcessedSlotTemplate} from '@/services/types';

import {deleteSlotTemplateAction, toggleSlotTemplateActiveAction} from '@/actions/adminSlotTemplates';

import {TemplatesTable} from './TemplatesTable';

import {RedirectCatcher} from '@/testing/RedirectCatcher';
import {renderWithDictionary} from '@/testing/renderWithDictionary';

vi.mock('@/actions/adminSlotTemplates', () => ({
  createSlotTemplateAction: vi.fn(),
  updateSlotTemplateAction: vi.fn(),
  toggleSlotTemplateActiveAction: vi.fn(),
  deleteSlotTemplateAction: vi.fn()
}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

const TEMPLATE: ProcessedSlotTemplate = {
  id: '22222222-2222-4222-8222-222222222222',
  workout_type_id: '33333333-3333-4333-8333-333333333333',
  workout: 'mfr',
  location: CLUB_LOCATION.ALPHA,
  day_of_week: DAY_OF_WEEK.MONDAY,
  start_time_local: '18:00:00',
  duration_minutes: 60,
  max_capacity: 10,
  price: 500,
  cancellation_deadline_hours: 24,
  is_active: true,
  recurrence_start_date: '2026-07-27',
  recurrence_end_date: null
};

const FAILURES = [
  {code: 'VALIDATION' as const, text: 'The data was not accepted. Check it and try again'},
  {code: 'UNEXPECTED' as const, text: 'Something went wrong. Please try again later'}
];

function renderTable(template = TEMPLATE) {
  renderWithDictionary(
    <RedirectCatcher>
      <TemplatesTable templates={[template]} workoutTypes={[]} locationOptions={[]} />
    </RedirectCatcher>
  );
}

function toggle() {
  renderTable();
  fireEvent.click(screen.getByRole('switch'));
}

async function deleteTemplate() {
  renderTable();
  fireEvent.click(screen.getByRole('button', {name: 'Delete Template'}));
  const dialog = await screen.findByRole('alertdialog');
  fireEvent.click(within(dialog).getByRole('button', {name: 'Delete Template'}));
}

describe('TemplatesTable', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // These tests run in America/New_York, where midnight in UTC is still the day before.
  it.each([
    {what: 'both its dates', start: '2026-08-01', end: '2026-12-31', period: '01.08.2026- 31.12.2026'},
    {what: 'no end date', start: '2027-01-01', end: null, period: '01.01.2027- Indefinite'}
  ])('shows the period of a template with $what as it is stored', ({start, end, period}) => {
    renderTable({...TEMPLATE, recurrence_start_date: start, recurrence_end_date: end});

    const column = screen.getAllByRole('columnheader').findIndex(header => header.textContent === 'Period');
    expect(screen.getAllByRole('cell')[column]).toHaveTextContent(period);
  });

  it('names the workout of a template', () => {
    renderTable();

    expect(screen.getByRole('cell', {name: 'MFR'})).toBeInTheDocument();
  });

  describe('activating and deactivating a template', () => {
    it.each([
      {isActive: true, text: 'Template activated'},
      {isActive: false, text: 'Template deactivated'}
    ])('says which of the two happened when the template is now active: $isActive', async ({isActive, text}) => {
      vi.mocked(toggleSlotTemplateActiveAction).mockResolvedValue({success: true, data: isActive});

      toggle();

      await waitFor(() => expect(toast.success).toHaveBeenCalledWith(text));
      expect(toggleSlotTemplateActiveAction).toHaveBeenCalledWith({templateId: TEMPLATE.id});
    });

    it.each(FAILURES)('shows the $code text when it fails', async ({code, text}) => {
      vi.mocked(toggleSlotTemplateActiveAction).mockResolvedValue({success: false, error: code});

      toggle();

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(text));
      expect(toast.success).not.toHaveBeenCalled();
    });

    it('shows the general message when the action cannot be reached', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(toggleSlotTemplateActiveAction).mockRejectedValue(new Error('network down'));

      toggle();

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something went wrong. Please try again later'));
    });

    it('lets the redirect to sign in through without an error message', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(toggleSlotTemplateActiveAction).mockImplementation(async () => redirect('/login'));

      toggle();

      expect(await screen.findByText('redirected')).toBeInTheDocument();
      expect(toast.error).not.toHaveBeenCalled();
    });
  });

  describe('deleting a template', () => {
    it('confirms the deletion', async () => {
      vi.mocked(deleteSlotTemplateAction).mockResolvedValue({success: true, data: undefined});

      await deleteTemplate();

      await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Template deleted'));
      expect(deleteSlotTemplateAction).toHaveBeenCalledWith({templateId: TEMPLATE.id});
    });

    it.each(FAILURES)('shows the $code text when it fails', async ({code, text}) => {
      vi.mocked(deleteSlotTemplateAction).mockResolvedValue({success: false, error: code});

      await deleteTemplate();

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(text));
      expect(toast.success).not.toHaveBeenCalled();
    });

    it('shows the general message when the action cannot be reached', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(deleteSlotTemplateAction).mockRejectedValue(new Error('network down'));

      await deleteTemplate();

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something went wrong. Please try again later'));
    });

    it('lets the redirect to sign in through without an error message', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(deleteSlotTemplateAction).mockImplementation(async () => redirect('/login'));

      await deleteTemplate();

      expect(await screen.findByText('redirected')).toBeInTheDocument();
      expect(toast.error).not.toHaveBeenCalled();
    });
  });
});
