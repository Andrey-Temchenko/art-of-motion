import React from 'react';

import {fireEvent, screen} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import type {Locale} from '@/lib/i18n/config';

import {requestPasswordResetAction} from '@/actions/auth';

import {ResetPasswordForm} from './ResetPasswordForm';

import {renderWithDictionary} from '@/testing/renderWithDictionary';

const page = vi.hoisted(() => ({search: ''}));

vi.mock('@/actions/auth', () => ({requestPasswordResetAction: vi.fn()}));
vi.mock('next/navigation', async importActual => ({
  ...(await importActual<object>()),
  useSearchParams: () => new URLSearchParams(page.search)
}));

const LINK_INVALID = 'This link is out of date or was opened in another browser. Request a new one';
const SENT = 'Check your email for a password reset link.';

function open(locale: Locale, query: Record<string, string> = {}) {
  page.search = new URLSearchParams(query).toString();
  renderWithDictionary(<ResetPasswordForm />, {locale});
}

function askForLink() {
  fireEvent.change(screen.getByLabelText('Email'), {target: {value: 'client@example.com'}});
  fireEvent.click(screen.getByRole('button', {name: 'Reset Password'}));
}

describe('ResetPasswordForm', () => {
  beforeEach(() => {
    vi.mocked(requestPasswordResetAction).mockReset().mockResolvedValue({success: true, data: undefined});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('says that the email is on its way', async () => {
    open('en');

    askForLink();

    expect(await screen.findByText(SENT)).toBeInTheDocument();
    expect(requestPasswordResetAction).toHaveBeenCalledExactlyOnceWith({email: 'client@example.com'});
  });

  it('tells a person who asks too often to wait', async () => {
    vi.mocked(requestPasswordResetAction).mockResolvedValue({success: false, error: 'RATE_LIMITED'});
    open('en');

    askForLink();

    expect(await screen.findByText('Too many attempts. Wait a few minutes and try again')).toBeInTheDocument();
    expect(screen.queryByText(SENT)).not.toBeInTheDocument();
  });

  it('tells the person when the server is out of reach', async () => {
    vi.mocked(requestPasswordResetAction).mockRejectedValue(new TypeError('Failed to fetch'));
    open('en');

    askForLink();

    expect(await screen.findByText('Something went wrong. Please try again later')).toBeInTheDocument();
  });

  it.each([
    ['uk' as const, 'Посилання застаріло або відкрите в іншому браузері. Запросіть нове'],
    ['ru' as const, 'Ссылка устарела или открыта в другом браузере. Запросите новую'],
    ['en' as const, LINK_INVALID]
  ])('says why the reset link did not work, in the language of the page: %s', (locale, text) => {
    open(locale, {error: 'RESET_LINK_INVALID'});

    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('replaces the reason in the address with the answer to the new request', async () => {
    open('en', {error: 'RESET_LINK_INVALID'});

    askForLink();

    expect(await screen.findByText(SENT)).toBeInTheDocument();
    expect(screen.queryByText(LINK_INVALID)).not.toBeInTheDocument();
  });

  it.each(['Your account is blocked, call us', 'GOOGLE_SIGN_IN_FAILED', 'toString', ''])(
    'shows nothing for any other value in the address: %s',
    error => {
      open('en', {error});

      expect(screen.queryByTestId('reset-password-error')).not.toBeInTheDocument();
    }
  );
});
