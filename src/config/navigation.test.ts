import {describe, expect, it} from 'vitest';

import {USER_ROLE} from '@/constants/roles';

import {getSignedInPath, withRequestedAddress} from './navigation';

const {CLIENT, ADMIN} = USER_ROLE;

describe('getSignedInPath', () => {
  it('leads to the default page for the role when no address was requested', () => {
    expect(getSignedInPath(null, CLIENT, 'en')).toBe('/en/dashboard/schedule');
    expect(getSignedInPath(null, ADMIN, 'en')).toBe('/en/admin');
    expect(getSignedInPath('', CLIENT, 'uk')).toBe('/uk/dashboard/schedule');
  });

  it.each([
    ['/en/dashboard/my-bookings', '/en/dashboard/my-bookings'],
    ['/dashboard/my-bookings', '/en/dashboard/my-bookings'],
    ['/en/dashboard', '/en/dashboard'],
    ['/en/dashboard/schedule?week=2#friday', '/en/dashboard/schedule?week=2#friday']
  ])('returns to the requested page of the dashboard: %s', (requested, expected) => {
    expect(getSignedInPath(requested, CLIENT, 'en')).toBe(expected);
    expect(getSignedInPath(requested, ADMIN, 'en')).toBe(expected);
  });

  it('puts the current language in place of the one in the address', () => {
    expect(getSignedInPath('/uk/dashboard/my-bookings', CLIENT, 'ru')).toBe('/ru/dashboard/my-bookings');
  });

  it('lets only an admin return to an admin page', () => {
    expect(getSignedInPath('/en/admin/slots', ADMIN, 'en')).toBe('/en/admin/slots');
    expect(getSignedInPath('/en/admin/slots', CLIENT, 'en')).toBe('/en/dashboard/schedule');
    expect(getSignedInPath('/en/admin', CLIENT, 'en')).toBe('/en/dashboard/schedule');
  });

  it.each([
    ['another site', 'https://evil.com'],
    ['a signed-in section of another site', 'https://evil.com/en/dashboard'],
    ['another site without a scheme', '//evil.com'],
    ['another site without a scheme, with a section', '//evil.com/dashboard'],
    ['another site behind a backslash', '/\\evil.com'],
    ['another site behind a tab', '/\t/evil.com/dashboard'],
    ['another site after a language', '/en//evil.com'],
    ['a script', 'javascript:alert(1)'],
    ['a path that only starts like the dashboard', '/dashboardevil'],
    ['a path that only starts like the admin section', '/en/administrator'],
    ['a page outside the signed-in sections', '/en/login'],
    ['the home page', '/en'],
    ['a malformed address', '//['],
    ['a path that climbs out', '/en/dashboard/../login'],
    ['a path that climbs out to another site', '/dashboard/..//evil.com'],
    ['a path that climbs out with encoded dots', '/en/dashboard/%2e%2e/login']
  ])('leads to the default page for the role instead of %s', (_, requested) => {
    expect(getSignedInPath(requested, CLIENT, 'en')).toBe('/en/dashboard/schedule');
    expect(getSignedInPath(requested, ADMIN, 'en')).toBe('/en/admin');
  });

  it('does not let a client climb from the dashboard into the admin section', () => {
    expect(getSignedInPath('/en/dashboard/../admin/slots', CLIENT, 'en')).toBe('/en/dashboard/schedule');
  });
});

describe('withRequestedAddress', () => {
  it('keeps the requested address whole, its own query included', () => {
    const link = withRequestedAddress('/en/register', '/en/dashboard/schedule?week=2&club=alpha');

    expect(link.startsWith('/en/register?')).toBe(true);
    expect(new URL(link, 'http://localhost').searchParams.get('redirect')).toBe(
      '/en/dashboard/schedule?week=2&club=alpha'
    );
  });

  it('leaves the link alone when no address was requested', () => {
    expect(withRequestedAddress('/en/register', null)).toBe('/en/register');
  });
});
