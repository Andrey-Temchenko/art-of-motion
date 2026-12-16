import {redirect} from 'next/navigation';
import React from 'react';

import {fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {toast} from 'sonner';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {CLUB_LOCATION} from '@/constants/locations';

import {DictionaryProvider} from '@/providers/dictionaryProvider';

import {confirmOccurrenceAction} from '@/actions/adminSlots';

import uk from '@/locales/generated/uk.json';

import {ConfirmOccurrenceDialog} from './ConfirmOccurrenceDialog';

import {RedirectCatcher} from '@/testing/RedirectCatcher';

vi.mock('@/actions/adminSlots', () => ({confirmOccurrenceAction: vi.fn()}));
vi.mock('sonner', () => ({toast: {success: vi.fn(), error: vi.fn()}}));

const TEMPLATE_ID = '44444444-4444-4444-8444-444444444444';

/** Opens the dialog of an occurrence the way the admin does, and gives the dialog. */
async function openDialog() {
  render(
    <DictionaryProvider dict={uk}>
      <RedirectCatcher>
        <ConfirmOccurrenceDialog
          occurrence={{
            templateId: TEMPLATE_ID,
            occurrenceDate: '2026-08-05',
            start_time_local: '06:20',
            workout_title_key: 'МФР',
            location: CLUB_LOCATION.ALPHA,
            max_capacity: 7,
            price: 499.5,
            cancellation_deadline_hours: 12
          }}
          locationLabel="Клуб Alpha"
        />
      </RedirectCatcher>
    </DictionaryProvider>
  );
  fireEvent.click(screen.getByRole('button', {name: 'Підтвердити'}));
  return within(await screen.findByRole('dialog'));
}

async function confirm() {
  const dialog = await openDialog();
  fireEvent.click(dialog.getByRole('button', {name: 'Підтвердити'}));
}

describe('ConfirmOccurrenceDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // The tests run in America/New_York, where this occurrence is still on the day before.
  it('sums up what will be created, and has no fields to change', async () => {
    const dialog = await openDialog();

    const summary = dialog.getAllByRole('term').map(term => [term.textContent, term.nextElementSibling?.textContent]);
    expect(summary).toEqual([
      ['Дата', '05.08.2026'],
      ['Час', '06:20'],
      ['Тренування', 'МФР'],
      ['Локація', 'Клуб Alpha'],
      ['Місця', '7'],
      ['Ціна', '499.5 ₴'],
      ['Дедлайн скасування (годин)', '12']
    ]);
    expect(dialog.queryAllByRole('textbox')).toEqual([]);
    expect(dialog.queryAllByRole('spinbutton')).toEqual([]);
    expect(dialog.queryAllByRole('combobox')).toEqual([]);
  });

  it('sends only the template and the date, says the slot was created and closes', async () => {
    vi.mocked(confirmOccurrenceAction).mockResolvedValue({success: true, data: undefined});

    await confirm();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Слот створено'));
    expect(confirmOccurrenceAction).toHaveBeenCalledExactlyOnceWith({templateId: TEMPLATE_ID, date: '2026-08-05'});
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('does not send the occurrence twice while the answer is on its way', async () => {
    const answer = Promise.withResolvers<Awaited<ReturnType<typeof confirmOccurrenceAction>>>();
    vi.mocked(confirmOccurrenceAction).mockReturnValue(answer.promise);

    await confirm();

    const button = await screen.findByRole('button', {name: 'Підтвердження...'});
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(confirmOccurrenceAction).toHaveBeenCalledOnce();

    // React holds back the transitions of the next tests until this one ends.
    answer.resolve({success: true, data: undefined});
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it.each([
    {code: 'OCCURRENCE_UNAVAILABLE' as const, text: 'Це заняття вже підтверджено або більше не пропонується'},
    {code: 'OVERLAP' as const, text: 'На цей час уже заплановано інше тренування'},
    {code: 'UNEXPECTED' as const, text: 'Щось пішло не так. Спробуйте пізніше'}
  ])('shows the $code text when it is refused, and does not report success', async ({code, text}) => {
    vi.mocked(confirmOccurrenceAction).mockResolvedValue({success: false, error: code});

    await confirm();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(text));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('shows the general message when the action cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(confirmOccurrenceAction).mockRejectedValue(new Error('network down'));

    await confirm();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Щось пішло не так. Спробуйте пізніше'));
  });

  it('lets the redirect to sign in through without an error message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(confirmOccurrenceAction).mockImplementation(async () => redirect('/login'));

    await confirm();

    expect(await screen.findByText('redirected')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
