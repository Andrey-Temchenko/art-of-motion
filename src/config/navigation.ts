import {USER_ROLE, type UserRoleType} from '@/constants/roles';

import {locales, type Locale} from '@/lib/i18n/config';

export const ROUTES = {
  ADMIN: {
    DASHBOARD: '/admin',
    CLIENTS: '/admin/clients',
    SLOTS: '/admin/slots',
    /** The slot details page as a route pattern, for revalidation; not a link. */
    SLOT_DETAILS_PATTERN: '/admin/slots/[id]',
    TEMPLATES: '/admin/slot-templates'
  },
  DASHBOARD: {
    ROOT: '/dashboard',
    SCHEDULE: '/dashboard/schedule',
    MY_BOOKINGS: '/dashboard/my-bookings'
  },
  AUTH: {
    LOGIN: '/login',
    REGISTER: '/register',
    RESET_PASSWORD: '/reset-password',
    /** Where a person sets a new password; a reset link leads here. */
    NEW_PASSWORD: '/reset-password/update',
    /** The route handler that Google and the reset link return to. It has no language in its address. */
    CALLBACK: '/api/auth/callback'
  },
  MARKETING: {
    HOME: '/'
  }
} as const;

/**
 * Returns the default dashboard route for a given user role.
 */
export const getDefaultDashboardRoute = (role: string | null | undefined): string => {
  if (role === USER_ROLE.ADMIN) {
    return ROUTES.ADMIN.DASHBOARD;
  }
  return ROUTES.DASHBOARD.SCHEDULE;
};

/**
 * Helper to build a localized route string.
 */
export const buildRoute = (locale: string, route: string): string => {
  // If the route is just '/', returning `/${locale}` instead of `/${locale}/`
  if (route === '/') {
    return `/${locale}`;
  }
  return `/${locale}${route}`;
};

/** The query parameter that carries the address a person was going to when they were sent to sign in. */
export const REQUESTED_ADDRESS_PARAM = 'redirect';

/** The query parameter that carries the requested address to the auth callback and back. */
export const CALLBACK_ADDRESS_PARAM = 'next';

/**
 * Adds the requested address to a link to an auth page, so that it survives the way there. The address
 * is passed on as it came: `getSignedInPath` checks it when it is used.
 */
export const withRequestedAddress = (path: string, requested: string | null): string =>
  requested ? `${path}?${new URLSearchParams({[REQUESTED_ADDRESS_PARAM]: requested})}` : path;

/**
 * Where a person goes after signing in: the page they asked for, in the current language, or the default
 * page for their role. The requested address comes from a link anyone can write, so this is a list of what
 * is allowed: a new signed-in section has to be added here.
 */
export const getSignedInPath = (requested: string | null, role: UserRoleType, locale: Locale): string => {
  const allowedSections =
    role === USER_ROLE.ADMIN ? [ROUTES.DASHBOARD.ROOT, ROUTES.ADMIN.DASHBOARD] : [ROUTES.DASHBOARD.ROOT];

  return getPathInSections(requested, allowedSections, locale) ?? buildRoute(locale, getDefaultDashboardRoute(role));
};

/**
 * The address to take along on the trip to Google: the requested page in the given language, or else the home
 * page, which carries the language alone. The role is not known yet, so `getSignedInPath` decides at the end.
 * Any other page is left out, or the auth callback could take the sign-in for a reset link.
 */
export const getReturnAddress = (requested: string | null, locale: Locale): string =>
  getPathInSections(requested, [ROUTES.DASHBOARD.ROOT, ROUTES.ADMIN.DASHBOARD], locale) ??
  buildRoute(locale, ROUTES.MARKETING.HOME);

/** The address in the given language when it is on this site and in one of the sections, or null. */
const getPathInSections = (requested: string | null, sections: string[], locale: Locale): string | null => {
  const address = parseOwnAddress(requested);
  const isInside = sections.some(section => address?.route === section || address?.route.startsWith(`${section}/`));
  return address && isInside ? `${buildRoute(locale, address.route)}${address.suffix}` : null;
};

/** The language in an address on this site, or null when it has none. */
export const getAddressLocale = (address: string | null): Locale | null => parseOwnAddress(address)?.locale ?? null;

/** Whether the address is exactly the new password page, with or without a language. */
export const isNewPasswordAddress = (address: string | null): boolean =>
  address === ROUTES.AUTH.NEW_PASSWORD ||
  locales.some(locale => address === buildRoute(locale, ROUTES.AUTH.NEW_PASSWORD));

interface OwnAddress {
  /** The language the path starts with, or null. */
  locale: Locale | null;
  /** The path without the language. */
  route: string;
  /** The query and the hash. */
  suffix: string;
}

/**
 * Reads an address the way a browser does (`..`, backslashes and tabs included). Returns null unless it
 * stays on the site it is opened from.
 */
const parseOwnAddress = (address: string | null): OwnAddress | null => {
  if (!address) return null;

  const ownSite = 'http://own-site.invalid';
  let url: URL;
  try {
    url = new URL(address, ownSite);
  } catch {
    return null;
  }
  if (url.origin !== ownSite) return null;

  const {pathname, search, hash} = url;
  const locale = locales.find(candidate => pathname === `/${candidate}` || pathname.startsWith(`/${candidate}/`));
  return {
    locale: locale ?? null,
    route: locale ? pathname.slice(`/${locale}`.length) || ROUTES.MARKETING.HOME : pathname,
    suffix: `${search}${hash}`
  };
};

/**
 * Helper to determine if a route is currently active.
 * Prevents base routes (like /admin or /dashboard) from remaining active
 * when navigating to sub-routes (like /admin/clients).
 */
export const isRouteActive = (pathname: string, href: string, locale: string): boolean => {
  const isBaseRoute =
    href === buildRoute(locale, ROUTES.ADMIN.DASHBOARD) || href === buildRoute(locale, ROUTES.DASHBOARD.ROOT);
  return pathname === href || (!isBaseRoute && pathname.startsWith(`${href}/`));
};

/**
 * Helper to build a cache revalidation path for Next.js App Router.
 * Next.js revalidatePath requires the folder segment pattern (e.g. '/[locale]/admin/slots').
 */
export const buildRevalidatePath = (route: string): string => {
  if (route === '/') return '/';
  return `/[locale]${route}`;
};
