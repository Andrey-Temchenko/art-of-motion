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
import type {ResetLinkKey} from '@/services/types';

/** Where Google and the reset link bring a person back, with a one-time key or without it after a failure. */
export async function GET(request: NextRequest): Promise<Response> {
  const params = request.nextUrl.searchParams;
  const requested = params.get(CALLBACK_ADDRESS_PARAM);
  const locale = getAddressLocale(requested) ?? detectLocale(request);
  const isResetLink = isNewPasswordAddress(requested);

  const path = isResetLink
    ? await openSession(params, getResetLinkKey(params), async key => {
        await openResetLink(key);
        return buildRoute(locale, ROUTES.AUTH.NEW_PASSWORD);
      })
    : await openSession(params, params.get('code'), async code =>
        getSignedInPath(requested, await completeSignIn(code), locale)
      );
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

/** The key in a reset link: the token that our email template puts there, or the code of Supabase's own template. */
function getResetLinkKey(params: URLSearchParams): ResetLinkKey | null {
  const tokenHash = params.get('token_hash');
  if (tokenHash) return {tokenHash};

  const code = params.get('code');
  return code ? {code} : null;
}

/** Opens the session with `open`, which returns where to go next, or logs why it could not and returns null. */
async function openSession<Key>(
  params: URLSearchParams,
  key: Key | null,
  open: (key: Key) => Promise<string>
): Promise<string | null> {
  if (!key) {
    // Supabase names the reason in the address; a person who cancelled at Google comes here as well.
    console.error('The auth callback got no key:', {
      error: params.get('error'),
      description: params.get('error_description')
    });
    return null;
  }

  try {
    return await open(key);
  } catch (error) {
    console.error('The auth callback could not open a session:', error);
    return null;
  }
}
