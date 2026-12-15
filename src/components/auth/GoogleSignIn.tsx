'use client';

import {unstable_rethrow, useSearchParams} from 'next/navigation';
import React, {useState, useTransition} from 'react';

import {getReturnAddress} from '@/config/navigation';

import {AUTH_FAILURE, AUTH_FAILURE_PARAM} from '@/constants/authFailure';

import {useClientDictionary} from '@/lib/i18n/useClientDictionary';

import {signInWithGoogleAction} from '@/actions/auth';

import {useRequestedAddress} from '@/hooks/useRequestedAddress';

import {Button} from '@/components/ui/button';

/** Signing in with Google, for the sign-in and the registration page: the divider, the error and the button. */
export function GoogleSignIn() {
  const {dict, locale} = useClientDictionary();
  const requestedAddress = useRequestedAddress();
  const failedAtGoogle = useSearchParams().get(AUTH_FAILURE_PARAM) === AUTH_FAILURE.GOOGLE_SIGN_IN_FAILED;

  // The error of a try on this page, empty once a try has begun. Before any try (null), the address may tell
  // how the last one ended.
  const [tryError, setTryError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const errorMsg = tryError ?? (failedAtGoogle ? dict.actionErrors.GOOGLE_SIGN_IN_FAILED : '');

  const handleClick = () => {
    setTryError('');
    startTransition(async () => {
      try {
        // It returns only failures: a success leaves this site for Google.
        const result = await signInWithGoogleAction({requestedAddress: getReturnAddress(requestedAddress, locale)});
        if (!result.success) setTryError(dict.actionErrors[result.error]);
      } catch (err) {
        unstable_rethrow(err);
        console.error('Google sign in error', err);
        setTryError(dict.actionErrors.UNEXPECTED);
      }
    });
  };

  return (
    <div>
      <div className="relative mt-2 mb-6">
        <div className="absolute inset-0 flex items-center">
          <span className="border-border w-full border-t" />
        </div>
        <div className="relative flex justify-center text-xs font-medium tracking-wider uppercase">
          <span className="bg-card text-muted-foreground px-4">{dict.auth.or}</span>
        </div>
      </div>

      {errorMsg && (
        <p data-testid="google-sign-in-error" className="text-destructive mb-4 text-center text-sm font-medium">
          {errorMsg}
        </p>
      )}

      <Button
        type="button"
        variant="outline"
        onClick={handleClick}
        disabled={isPending}
        className="text-foreground border-border/80 bg-background hover:bg-secondary hover:border-primary/50 h-14 w-full rounded-full border font-bold shadow-sm transition-all duration-300">
        <svg
          className="mr-3 h-5 w-5"
          aria-hidden="true"
          focusable="false"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 488 512">
          <path
            fill="currentColor"
            d="M488 261.8C488 403.3 391.1 504 248 504 110.8 504 0 393.2 0 256S110.8 8 248 8c66.8 0 123 24.5 166.3 64.9l-67.5 64.9C258.5 52.6 94.3 116.6 94.3 256c0 86.5 69.1 156.6 153.7 156.6 98.2 0 135-70.4 140.8-106.9H248v-85.3h236.1c2.3 12.7 3.9 24.9 3.9 41.4z"></path>
        </svg>
        {dict.auth.continueWithGoogle}
      </Button>
    </div>
  );
}
