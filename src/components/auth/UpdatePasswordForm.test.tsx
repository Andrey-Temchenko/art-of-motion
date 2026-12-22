import {redirect} from 'next/navigation';
import React from 'react';

import {fireEvent, screen, waitFor} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {USER_ROLE} from '@/constants/roles';

import {setNewPasswordAction} from '@/actions/auth';

import {UpdatePasswordForm} from './UpdatePasswordForm';

import {RedirectCatcher} from '@/testing/RedirectCatcher';
import {renderWithDictionary} from '@/testing/renderWithDictionary';

const push = vi.hoisted(() => vi.fn());

vi.mock('@/actions/auth', () => ({setNewPasswordAction: vi.fn()}));
vi.mock('next/navigation', async importActual => ({
  ...(await importActual<object>()),
  useRouter: () => ({push})
}));

function submit(password: string, confirmPassword = password) {
  renderWithDictionary(
    <RedirectCatcher>
      <UpdatePasswordForm />
    </RedirectCatcher>
  );
  fireEvent.change(screen.getByLabelText('New Password'), {target: {value: password}});
  fireEvent.change(screen.getByLabelText('Confirm Password'), {target: {value: confirmPassword}});
  fireEvent.click(screen.getByRole('button', {name: 'Update Password'}));
}

describe('UpdatePasswordForm', () => {
  beforeEach(() => {
    push.mockReset();
    vi.mocked(setNewPasswordAction).mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    [USER_ROLE.CLIENT, '/en/dashboard/schedule'],
    [USER_ROLE.ADMIN, '/en/admin']
  ])('leads to the default page for the role after a new password: %s', async (role, path) => {
    vi.mocked(setNewPasswordAction).mockResolvedValue({success: true, data: role});

    submit('new-password');

    await waitFor(() => expect(push).toHaveBeenCalledExactlyOnceWith(path));
    expect(setNewPasswordAction).toHaveBeenCalledExactlyOnceWith({
      password: 'new-password',
      confirmPassword: 'new-password'
    });
  });

  it.each([
    ['SAME_PASSWORD' as const, 'This is your current password. Choose a different one'],
    ['WEAK_PASSWORD' as const, 'This password is too weak. Choose a stronger one']
  ])('says why the password was refused and stays: %s', async (error, text) => {
    vi.mocked(setNewPasswordAction).mockResolvedValue({success: false, error});

    submit('new-password');

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it('follows the redirect to the sign-in page when the session is gone', async () => {
    vi.mocked(setNewPasswordAction).mockImplementation(async () => redirect('/login'));

    submit('new-password');

    expect(await screen.findByText('redirected')).toBeInTheDocument();
  });

  it('tells the person when the server is out of reach', async () => {
    vi.mocked(setNewPasswordAction).mockRejectedValue(new TypeError('Failed to fetch'));

    submit('new-password');

    expect(await screen.findByText('Something went wrong. Please try again later')).toBeInTheDocument();
  });

  it('asks to repeat the same password, and sends nothing', async () => {
    submit('new-password', 'other-password');

    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
    expect(setNewPasswordAction).not.toHaveBeenCalled();
  });
});
