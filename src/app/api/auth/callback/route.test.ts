// @vitest-environment node
import {NextRequest} from 'next/server';

import {AuthApiError} from '@supabase/supabase-js';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {USER_ROLE} from '@/constants/roles';

import {completeSignIn, openResetLink} from '@/services/authService';

import {GET} from './route';

vi.mock('@/services/authService', () => ({completeSignIn: vi.fn(), openResetLink: vi.fn()}));

const SITE = 'https://site.example';

/** Opens the callback with this query and returns the address it answers with. */
async function open(query: Record<string, string>, headers: Record<string, string> = {}): Promise<URL> {
  const request = new NextRequest(`${SITE}/api/auth/callback?${new URLSearchParams(query)}`, {headers});
  const response = await GET(request);

  expect(response.status).toBe(307);
  return new URL(response.headers.get('location') ?? '');
}

describe('auth callback', () => {
  beforeEach(() => {
    vi.mocked(completeSignIn).mockReset().mockResolvedValue(USER_ROLE.CLIENT);
    vi.mocked(openResetLink).mockReset().mockResolvedValue();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('after a successful sign-in', () => {
    it('leads to the requested page', async () => {
      const address = await open({code: 'code-1', next: '/en/dashboard/my-bookings?page=2'});

      expect(address.href).toBe(`${SITE}/en/dashboard/my-bookings?page=2`);
      expect(completeSignIn).toHaveBeenCalledExactlyOnceWith('code-1');
    });

    it.each([
      [USER_ROLE.CLIENT, '/ru/dashboard/schedule'],
      [USER_ROLE.ADMIN, '/ru/admin']
    ])('leads to the default page for the role when only the language was passed: %s', async (role, path) => {
      vi.mocked(completeSignIn).mockResolvedValue(role);

      expect((await open({code: 'code-1', next: '/ru'})).href).toBe(`${SITE}${path}`);
    });

    it.each(['https://evil.com/en/dashboard', '//evil.com', '/en/admin/slots'])(
      'leads a client to the schedule instead of %s',
      async next => {
        const address = await open({code: 'code-1', next});

        expect(address.origin).toBe(SITE);
        expect(address.pathname).toMatch(/^\/(uk|en)\/dashboard\/schedule$/);
      }
    );
  });

  describe('language', () => {
    it('is the one in the requested address, whatever the cookie and the browser say', async () => {
      const address = await open(
        {code: 'code-1', next: '/ru/dashboard'},
        {cookie: 'NEXT_LOCALE=en', 'accept-language': 'en-US'}
      );

      expect(address.pathname).toBe('/ru/dashboard');
    });

    it.each([
      ['the cookie', {cookie: 'NEXT_LOCALE=ru', 'accept-language': 'en-US'}, '/ru/dashboard/schedule'],
      ['the browser when there is no cookie', {'accept-language': 'en-US,en;q=0.9'}, '/en/dashboard/schedule'],
      [
        'the browser when the cookie is unknown',
        {cookie: 'NEXT_LOCALE=de', 'accept-language': 'ru'},
        '/ru/dashboard/schedule'
      ],
      ['the site when nothing else is known', {'accept-language': 'de-DE'}, '/uk/dashboard/schedule']
    ])('comes from %s when the address has none', async (_, headers, path) => {
      expect((await open({code: 'code-1'}, headers)).pathname).toBe(path);
    });
  });

  describe('a reset link', () => {
    it('opens the new password page, and asks for no role, so a failure to read it does not waste the link', async () => {
      const address = await open({token_hash: 'hash-1', next: '/reset-password/update'}, {'accept-language': 'en'});

      expect(address.href).toBe(`${SITE}/en/reset-password/update`);
      expect(openResetLink).toHaveBeenCalledExactlyOnceWith({tokenHash: 'hash-1'});
      expect(completeSignIn).not.toHaveBeenCalled();
    });

    it("works with a code as well, which the link from Supabase's own email template brings", async () => {
      const address = await open({code: 'code-1', next: '/en/reset-password/update'});

      expect(address.href).toBe(`${SITE}/en/reset-password/update`);
      expect(openResetLink).toHaveBeenCalledExactlyOnceWith({code: 'code-1'});
    });

    it('keeps the language in its address', async () => {
      const address = await open({token_hash: 'hash-1', next: '/ru/reset-password/update'});

      expect(address.href).toBe(`${SITE}/ru/reset-password/update`);
    });

    it('leads to the page for a new link with the code when it fails, and logs the cause', async () => {
      const cause = new AuthApiError('Any text', 403, 'otp_expired');
      vi.mocked(openResetLink).mockRejectedValue(cause);

      const address = await open({token_hash: 'hash-1', next: '/reset-password/update'}, {'accept-language': 'en'});

      expect(address.href).toBe(`${SITE}/en/reset-password?error=RESET_LINK_INVALID`);
      expect(console.error).toHaveBeenCalledWith(expect.any(String), cause);
    });

    it('does the same when Supabase says it is out of date, and passes none of the text in the address on', async () => {
      const address = await open({
        next: '/ru/reset-password/update',
        error: 'access_denied',
        error_code: 'otp_expired',
        error_description: 'Words of a stranger'
      });

      expect(address.href).toBe(`${SITE}/ru/reset-password?error=RESET_LINK_INVALID`);
      expect(openResetLink).not.toHaveBeenCalled();
    });
  });

  describe('after a failed Google sign-in', () => {
    it('does not take the token of a reset link for a sign-in', async () => {
      const address = await open({token_hash: 'hash-1', next: '/en/dashboard'});

      expect(address.pathname).toBe('/en/login');
      expect(completeSignIn).not.toHaveBeenCalled();
      expect(openResetLink).not.toHaveBeenCalled();
    });

    it('leads to the sign-in page with the code, in the language the person was reading, and logs the cause', async () => {
      const cause = new AuthApiError('Any text', 404, 'flow_state_not_found');
      vi.mocked(completeSignIn).mockRejectedValue(cause);

      const address = await open({code: 'code-1', next: '/ru'});

      expect(address.pathname).toBe('/ru/login');
      expect(address.searchParams.get('error')).toBe('GOOGLE_SIGN_IN_FAILED');
      expect(console.error).toHaveBeenCalledWith(expect.any(String), cause);
    });

    it('does the same when the person cancelled it, and passes none of the text in the address on', async () => {
      const address = await open({next: '/ru', error: 'access_denied', error_description: 'Words of a stranger'});

      expect(address.pathname).toBe('/ru/login');
      expect(address.searchParams.get('error')).toBe('GOOGLE_SIGN_IN_FAILED');
      expect(address.href).not.toContain('stranger');
      expect(completeSignIn).not.toHaveBeenCalled();
    });

    it('keeps the requested page for the next try', async () => {
      const address = await open({next: '/en/dashboard/my-bookings', error: 'access_denied'});

      expect(address.searchParams.get('redirect')).toBe('/en/dashboard/my-bookings');
    });
  });
});
