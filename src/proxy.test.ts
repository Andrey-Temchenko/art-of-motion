// @vitest-environment node
import {NextRequest} from 'next/server';

import {createServerClient, type CookieMethodsServer} from '@supabase/ssr';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import {proxy} from './proxy';

vi.mock('@supabase/ssr', () => ({createServerClient: vi.fn()}));

const SITE = 'https://site.example';

type SessionCookies = Parameters<NonNullable<CookieMethodsServer['setAll']>>[0];

/** A long session is stored in several cookies. */
const REFRESHED_SESSION: SessionCookies = [
  {name: 'sb-auth-token.0', value: 'fresh-0', options: {path: '/', maxAge: 3600, sameSite: 'lax'}},
  {name: 'sb-auth-token.1', value: 'fresh-1', options: {path: '/', maxAge: 3600, sameSite: 'lax'}}
];

/** What Supabase writes when the session cannot be refreshed. */
const REMOVED_SESSION: SessionCookies = [
  {name: 'sb-auth-token.0', value: '', options: {path: '/', maxAge: 0, sameSite: 'lax'}},
  {name: 'sb-auth-token.1', value: '', options: {path: '/', maxAge: 0, sameSite: 'lax'}}
];

/** Supabase finds this session in the request, and writes these cookies while it checks it. */
function withSession(claims: {sub: string} | null, written: SessionCookies = []) {
  vi.mocked(createServerClient).mockImplementation((_url, _key, {cookies}) => {
    const getClaims = async () => {
      if (written.length > 0) await (cookies as CookieMethodsServer).setAll?.(written, {});
      return {data: claims && {claims}, error: null};
    };
    return {auth: {getClaims}} as never;
  });
}

function send(path: string, init?: ConstructorParameters<typeof NextRequest>[1]) {
  return proxy(new NextRequest(`${SITE}${path}`, init));
}

const PROTECTED_PAGES = ['/en/dashboard/my-bookings', '/en/admin/slots'];

describe('proxy', () => {
  beforeEach(() => {
    vi.mocked(createServerClient).mockReset();
  });

  it('keeps the refreshed session when it adds the language to the address', async () => {
    withSession({sub: 'person-id'}, REFRESHED_SESSION);

    const response = await send('/dashboard/schedule', {headers: {'accept-language': 'en'}});

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`${SITE}/en/dashboard/schedule`);
    expect(response.headers.getSetCookie()).toEqual([
      expect.stringMatching(/^sb-auth-token\.0=fresh-0; Path=\/;.*Max-Age=3600;.*SameSite=lax/),
      expect.stringMatching(/^sb-auth-token\.1=fresh-1; Path=\/;.*Max-Age=3600;.*SameSite=lax/)
    ]);
  });

  it('passes on the removal of an expired session when it leads to the sign-in page', async () => {
    withSession(null, REMOVED_SESSION);

    const response = await send('/en/dashboard/my-bookings', {headers: {'accept-language': 'en'}});

    expect(response.headers.get('location')).toMatch(`${SITE}/en/login?`);
    expect(response.headers.getSetCookie()).toEqual([
      expect.stringMatching(/^sb-auth-token\.0=; Path=\/;.*Max-Age=0;/),
      expect.stringMatching(/^sb-auth-token\.1=; Path=\/;.*Max-Age=0;/)
    ]);
  });

  describe('a request to a protected page without a session', () => {
    beforeEach(() => withSession(null));

    it.each(PROTECTED_PAGES)('leads to the sign-in page with the requested address: %s', async path => {
      const response = await send(path, {headers: {'accept-language': 'en'}});

      expect(response.status).toBe(307);
      const address = new URL(response.headers.get('location') ?? '');
      expect(address.origin + address.pathname).toBe(`${SITE}/en/login`);
      expect(Object.fromEntries(address.searchParams)).toEqual({redirect: path});
    });

    it.each(PROTECTED_PAGES)('is let through when it calls an action: %s', async path => {
      const response = await send(path, {method: 'POST', headers: {'next-action': 'action-id'}});

      expect(response.headers.get('location')).toBeNull();
      // How Next.js marks a request that goes on to its page.
      expect(response.headers.get('x-middleware-next')).toBe('1');
    });
  });
});
