import {redirect} from 'next/navigation';
import React from 'react';

import {fireEvent, screen, waitFor} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import type {Locale} from '@/lib/i18n/config';

import {signInWithGoogleAction} from '@/actions/auth';

import {GoogleSignIn} from './GoogleSignIn';

import {RedirectCatcher} from '@/testing/RedirectCatcher';
import {renderWithDictionary} from '@/testing/renderWithDictionary';

const page = vi.hoisted(() => ({search: ''}));

vi.mock('@/actions/auth', () => ({signInWithGoogleAction: vi.fn()}));
vi.mock('next/navigation', async importActual => ({
  ...(await importActual<object>()),
  useSearchParams: () => new URLSearchParams(page.search)
}));

const FAILED = 'Google sign-in did not work. Try again or use your email';
const UNEXPECTED = 'Something went wrong. Please try again later';

function open(locale: Locale, query: Record<string, string> = {}) {
  page.search = new URLSearchParams(query).toString();
  renderWithDictionary(
    <RedirectCatcher>
      <GoogleSignIn />
    </RedirectCatcher>,
    {locale}
  );
}

describe('GoogleSignIn', () => {
  beforeEach(() => {
    vi.mocked(signInWithGoogleAction).mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['uk' as const, 'або', 'Продовжити з Google'],
    ['ru' as const, 'или', 'Продолжить с Google'],
    ['en' as const, 'or', 'Continue with Google']
  ])('is in the language of the page: %s', (locale, divider, button) => {
    open(locale);

    expect(screen.getByText(divider)).toBeInTheDocument();
    expect(screen.getByRole('button', {name: button})).toBeInTheDocument();
  });

  it.each([
    ['the page the person was going to', {redirect: '/ru/dashboard/my-bookings'}, '/ru/dashboard/my-bookings'],
    ['that page in the language they read now', {redirect: '/uk/dashboard'}, '/ru/dashboard'],
    ['the language alone when there is no such page', {}, '/ru']
  ])('passes on %s, and leaves for Google', async (_, query, requestedAddress) => {
    vi.mocked(signInWithGoogleAction).mockImplementation(async () => redirect('https://google.example'));
    open('ru', query);

    fireEvent.click(screen.getByRole('button'));

    expect(await screen.findByText('redirected')).toBeInTheDocument();
    expect(signInWithGoogleAction).toHaveBeenCalledExactlyOnceWith({requestedAddress});
  });

  it('tells the person when the sign-in could not start, and lets them try again', async () => {
    vi.mocked(signInWithGoogleAction).mockResolvedValue({success: false, error: 'UNEXPECTED'});
    open('en');

    fireEvent.click(screen.getByRole('button'));

    expect(await screen.findByText(UNEXPECTED)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button')).toBeEnabled());
  });

  it('tells the person when the server is out of reach', async () => {
    vi.mocked(signInWithGoogleAction).mockRejectedValue(new TypeError('Failed to fetch'));
    open('en');

    fireEvent.click(screen.getByRole('button'));

    expect(await screen.findByText(UNEXPECTED)).toBeInTheDocument();
  });

  it('tells a person who came back from Google without signing in', () => {
    open('en', {error: 'GOOGLE_SIGN_IN_FAILED'});

    expect(screen.getByText(FAILED)).toBeInTheDocument();
  });

  it('replaces the reason in the address with the one of the new try', async () => {
    vi.mocked(signInWithGoogleAction).mockResolvedValue({success: false, error: 'UNEXPECTED'});
    open('en', {error: 'GOOGLE_SIGN_IN_FAILED'});

    fireEvent.click(screen.getByRole('button'));

    expect(await screen.findByText(UNEXPECTED)).toBeInTheDocument();
    expect(screen.queryByText(FAILED)).not.toBeInTheDocument();
  });

  it.each(['Your account is blocked, call us', 'RATE_LIMITED', 'toString', ''])(
    'shows nothing for any other value in the address: %s',
    error => {
      open('en', {error});

      expect(screen.queryByTestId('google-sign-in-error')).not.toBeInTheDocument();
    }
  );
});
