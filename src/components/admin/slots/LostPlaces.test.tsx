import React from 'react';

import {fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {toast} from 'sonner';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_CANCELLED_BY} from '@/constants/bookingCancelledBy';

import {DictionaryProvider} from '@/providers/dictionaryProvider';

import type {ProcessedAdminBooking} from '@/services/types';

import en from '@/locales/generated/en.json';

import {LostPlaces} from './LostPlaces';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

const writeText = vi.fn<(text: string) => Promise<void>>();

function lostPlaceOf(clientName: string, clientEmail: string | null): ProcessedAdminBooking {
  return {
    id: `booking-of-${clientName}`,
    state: {kind: 'cancelled', by: BOOKING_CANCELLED_BY.SLOT},
    createdAt: '2026-07-20T10:00:00.000Z',
    clientName,
    clientEmail,
    isCancellable: false
  };
}

const OLENA = lostPlaceOf('Olena', 'olena@test.com');
const TARAS = lostPlaceOf('Taras', null);
const IVAN = lostPlaceOf('Ivan', 'ivan@test.com');

function show(bookings: ProcessedAdminBooking[]) {
  return render(
    <DictionaryProvider dict={en}>
      <LostPlaces bookings={bookings} dict={en} />
    </DictionaryProvider>
  );
}

describe('LostPlaces', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('navigator', {clipboard: {writeText}});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows how many people lost their place and who they are, one without an email included', () => {
    show([OLENA, TARAS, IVAN]);

    expect(screen.getByRole('heading', {name: 'Clients who lost their place: 3'})).toBeInTheDocument();
    const [olena, taras, ivan] = screen.getAllByRole('listitem');
    expect(within(olena).getByText('Olena')).toBeInTheDocument();
    expect(within(olena).getByText('olena@test.com')).toBeInTheDocument();
    expect(within(taras).getByText('Taras')).toBeInTheDocument();
    expect(within(taras).getByText('No email')).toBeInTheDocument();
    expect(within(ivan).getByText('ivan@test.com')).toBeInTheDocument();
  });

  it('copies all the emails at once, leaves out the client without one, and confirms it', async () => {
    writeText.mockResolvedValue();
    show([OLENA, TARAS, IVAN]);

    fireEvent.click(screen.getByRole('button', {name: 'Copy all emails'}));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('The emails are copied'));
    expect(writeText).toHaveBeenCalledExactlyOnceWith('olena@test.com, ivan@test.com');
  });

  it('says so when the browser refuses to copy', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    writeText.mockRejectedValue(new Error('not allowed'));
    show([OLENA]);

    fireEvent.click(screen.getByRole('button', {name: 'Copy all emails'}));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Could not copy. Select the emails and copy them by hand')
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('offers nothing to copy when nobody on the list has an email', () => {
    show([TARAS]);

    expect(screen.getByText('Taras')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows no block when nobody lost a place', () => {
    const {container} = show([]);

    expect(container).toBeEmptyDOMElement();
  });
});
