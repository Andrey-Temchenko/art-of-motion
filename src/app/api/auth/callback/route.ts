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

import {detectLocale} from '@/lib/i18n/detectLocale';

import {completeSignIn, openResetLink} from '@/services/authService';

/** Where Google and the reset link bring a person back, with a one-time code or without it after a failure. */
export async function GET(request: NextRequest): Promise<Response> {
  const requested = request.nextUrl.searchParams.get(CALLBACK_ADDRESS_PARAM);
  const locale = getAddressLocale(requested) ?? detectLocale(request);
  const isResetLink = isNewPasswordAddress(requested);

  const path = await openSession(request.nextUrl.searchParams, async code => {
    if (isResetLink) {
      await openResetLink(code);
      return buildRoute(locale, ROUTES.AUTH.NEW_PASSWORD);
    }
    return getSignedInPath(requested, await completeSignIn(code), locale);
  });
  if (path) return NextResponse.redirect(new URL(path, request.url));

  const failure = isResetLink
    ? {path: buildRoute(locale, ROUTES.AUTH.RESET_PASSWORD), code: AUTH_FAILURE.RESET_LINK_INVALID}
    : {
        path: withRequestedAddress(buildRoute(locale, ROUTES.AUTH.LOGIN), requested),
        code: AUTH_FAILURE.GOOGLE_SIGN_IN_FAILED
      };
  const failureUrl = new URL(failure.path, request.url);
  failureUrl.searchParams.set(AUTH_FAILURE_PARAM, failure.code);
  return NextResponse.redirect(failureUrl);
}

/** Opens the session with `open`, which returns where to go next, or logs why it could not and returns null. */
async function openSession(params: URLSearchParams, open: (code: string) => Promise<string>): Promise<string | null> {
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
    return await open(code);
  } catch (error) {
    console.error('The auth callback could not open a session:', error);
    return null;
  }
}
