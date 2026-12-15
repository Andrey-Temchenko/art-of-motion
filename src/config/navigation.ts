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
    RESET_PASSWORD: '/reset-password'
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

  const address = requested ? parseOwnAddress(requested) : null;
  if (address) {
    const language = locales.find(candidate => address.pathname.startsWith(`/${candidate}/`));
    const route = language ? address.pathname.slice(`/${language}`.length) : address.pathname;

    if (allowedSections.some(section => route === section || route.startsWith(`${section}/`))) {
      return `${buildRoute(locale, route)}${address.search}${address.hash}`;
    }
  }

  return buildRoute(locale, getDefaultDashboardRoute(role));
};

/**
 * Reads an address the way a browser does (`..`, backslashes and tabs included). Returns null unless it
 * stays on the site it is opened from.
 */
const parseOwnAddress = (address: string): URL | null => {
  const ownSite = 'http://own-site.invalid';
  try {
    const url = new URL(address, ownSite);
    return url.origin === ownSite ? url : null;
  } catch {
    return null;
  }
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
