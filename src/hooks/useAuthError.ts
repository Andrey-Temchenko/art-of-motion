import {useSearchParams} from 'next/navigation';
import {useState} from 'react';

import {AUTH_FAILURE_PARAM, type AuthFailureType} from '@/constants/authFailure';

import {useClientDictionary} from '@/lib/i18n/useClientDictionary';

interface AuthError {
  /** The text to show, or an empty string. */
  errorMsg: string;
  /** Sets the error of a try on this page; an empty string once a try has begun. */
  setErrorMsg: (message: string) => void;
}

/**
 * The error on a page that the auth callback leads to after a failure. Before any try on the page, the address
 * may tell why the person is here. Anyone can write an address, so only the given code has a text.
 */
export function useAuthError(failure: AuthFailureType): AuthError {
  const {dict} = useClientDictionary();
  const failedBefore = useSearchParams().get(AUTH_FAILURE_PARAM) === failure;
  // Null until the first try on this page.
  const [tryError, setTryError] = useState<string | null>(null);

  return {
    errorMsg: tryError ?? (failedBefore ? dict.actionErrors[failure] : ''),
    setErrorMsg: setTryError
  };
}
