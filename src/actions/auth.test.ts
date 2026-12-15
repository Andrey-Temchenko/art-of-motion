import {headers} from 'next/headers';

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {startGoogleSignIn} from '@/services/authService';

import {signInWithGoogleAction} from './auth';

vi.mock('next/headers', () => ({headers: vi.fn()}));
vi.mock('@/services/authService', () => ({
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  startGoogleSignIn: vi.fn()
}));

const GOOGLE_URL = 'https://project.supabase.example/auth/v1/authorize?provider=google';

function requestWith(values: Record<string, string>) {
  // `headers()` answers with Next.js's read-only headers, which are standard `Headers` for reading.
  vi.mocked(headers).mockResolvedValue(new Headers(values) as Awaited<ReturnType<typeof headers>>);
}

/** The address Google was asked to return to. */
function callbackUrl(): URL {
  return new URL(vi.mocked(startGoogleSignIn).mock.calls[0][0]);
}

describe('signInWithGoogleAction', () => {
  beforeEach(() => {
    vi.mocked(startGoogleSignIn).mockReset().mockResolvedValue(GOOGLE_URL);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    requestWith({origin: 'https://preview.example'});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("redirects to Google's address", async () => {
    await expect(signInWithGoogleAction({requestedAddress: '/ru'})).rejects.toMatchObject({
      digest: expect.stringContaining(GOOGLE_URL)
    });
  });

  it('asks Google to return to the callback of the site the person is on, with the requested address whole', async () => {
    const requestedAddress = '/ru/dashboard/schedule?week=2&club=alpha';

    await expect(signInWithGoogleAction({requestedAddress})).rejects.toThrow('NEXT_REDIRECT');

    expect(callbackUrl().origin).toBe('https://preview.example');
    expect(callbackUrl().pathname).toBe('/api/auth/callback');
    expect([...callbackUrl().searchParams]).toEqual([['next', requestedAddress]]);
  });

  it('takes nothing from the page the request came from', async () => {
    requestWith({origin: 'https://preview.example', referer: 'https://preview.example/en/login'});

    await expect(signInWithGoogleAction({requestedAddress: '/ru'})).rejects.toThrow('NEXT_REDIRECT');

    expect([...callbackUrl().searchParams]).toEqual([['next', '/ru']]);
  });

  it('answers UNEXPECTED when the sign-in cannot start, and logs the cause', async () => {
    const cause = new Error('Supabase is down');
    vi.mocked(startGoogleSignIn).mockRejectedValue(cause);

    await expect(signInWithGoogleAction({requestedAddress: '/ru'})).resolves.toEqual({
      success: false,
      error: 'UNEXPECTED'
    });
    expect(console.error).toHaveBeenCalledWith(expect.any(String), cause);
  });
});
