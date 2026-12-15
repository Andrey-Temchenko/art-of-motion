import {redirect} from 'next/navigation';
import React from 'react';

import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {toast} from 'sonner';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {DAY_OF_WEEK} from '@/constants/dayOfWeek';
import {CLUB_LOCATION} from '@/constants/locations';

import type {SlotTemplateInput} from '@/lib/validators/slotTemplates';

import {DictionaryProvider} from '@/providers/dictionaryProvider';

import {createSlotTemplateAction, updateSlotTemplateAction} from '@/actions/adminSlotTemplates';

import uk from '@/locales/generated/uk.json';

import {TemplateForm} from './TemplateForm';

import {RedirectCatcher} from '@/testing/RedirectCatcher';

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

/** Submits a filled-in form: an existing template when it has an id, a new one otherwise. */
function submit(templateId?: string) {
  render(
    <DictionaryProvider dict={uk}>
      <RedirectCatcher>
        <TemplateForm
          workoutTypes={[]}
          locationOptions={[]}
          templateId={templateId}
          initialData={TEMPLATE}
          onSuccess={onSuccess}
        />
      </RedirectCatcher>
    </DictionaryProvider>
  );
  fireEvent.click(screen.getByRole('button', {name: templateId ? 'Зберегти' : 'Створити шаблон'}));
}

describe('TemplateForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a template from the typed values and says it was created', async () => {
    vi.mocked(createSlotTemplateAction).mockResolvedValue({success: true, data: undefined});

    submit();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Шаблон створено'));
    expect(createSlotTemplateAction).toHaveBeenCalledWith(TEMPLATE);
    expect(updateSlotTemplateAction).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it('saves an existing template under its id and says it was updated', async () => {
    vi.mocked(updateSlotTemplateAction).mockResolvedValue({success: true, data: undefined});

    submit(TEMPLATE_ID);

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Шаблон оновлено'));
    expect(updateSlotTemplateAction).toHaveBeenCalledWith({templateId: TEMPLATE_ID, template: TEMPLATE});
    expect(createSlotTemplateAction).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it.each([
    {code: 'VALIDATION' as const, text: 'Дані не прийнято. Перевірте їх і спробуйте ще раз'},
    {code: 'UNEXPECTED' as const, text: 'Щось пішло не так. Спробуйте пізніше'}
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

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Щось пішло не так. Спробуйте пізніше'));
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
