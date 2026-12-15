import {NextResponse, type NextRequest} from 'next/server';

import {
  buildRoute,
  CALLBACK_ADDRESS_PARAM,
  getAddressLocale,
  getSignedInPath,
  isNewPasswordAddress,
  ROUTES,
  withRequestedAddress
} from '@/config/navigation';

import {AUTH_FAILURE, AUTH_FAILURE_PARAM} from '@/constants/authFailure';
import type {UserRoleType} from '@/constants/roles';

import {detectLocale} from '@/lib/i18n/detectLocale';

import {completeSignIn} from '@/services/authService';

/** Where Google and the reset link bring a person back, with a one-time code or without it after a failure. */
export async function GET(request: NextRequest): Promise<Response> {
  const requested = request.nextUrl.searchParams.get(CALLBACK_ADDRESS_PARAM);
  const locale = getAddressLocale(requested) ?? detectLocale(request);
  const isResetLink = isNewPasswordAddress(requested);

  const role = await openSession(request.nextUrl.searchParams);
  const redirectTo = (path: string) => NextResponse.redirect(new URL(path, request.url));

  if (role) {
    return redirectTo(
      isResetLink ? buildRoute(locale, ROUTES.AUTH.NEW_PASSWORD) : getSignedInPath(requested, role, locale)
    );
  }

  const signInPath = buildRoute(locale, ROUTES.AUTH.LOGIN);
  // A failed reset link gets its own page and code in #63; until then it names no reason, as before.
  if (isResetLink) return redirectTo(signInPath);

  const signInUrl = new URL(withRequestedAddress(signInPath, requested), request.url);
  signInUrl.searchParams.set(AUTH_FAILURE_PARAM, AUTH_FAILURE.GOOGLE_SIGN_IN_FAILED);
  return NextResponse.redirect(signInUrl);
}

/** Opens the session and returns the person's role, or logs why it could not and returns null. */
async function openSession(params: URLSearchParams): Promise<UserRoleType | null> {
  const code = params.get('code');
  if (!code) {
    // Supabase names the reason in the address; a person who cancelled at Google comes here as well.
    console.error('The auth callback got no code:', {
      error: params.get('error'),
      description: params.get('error_description')
    });
    return null;
  }

  try {
    return await completeSignIn(code);
  } catch (error) {
    console.error('The auth callback could not open a session:', error);
    return null;
  }
}
