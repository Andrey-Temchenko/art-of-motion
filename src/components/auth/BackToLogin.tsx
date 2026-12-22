import Link from 'next/link';
import React from 'react';

import {buildRoute, ROUTES} from '@/config/navigation';

import type {Locale} from '@/lib/i18n/config';
import type {Dictionary} from '@/lib/i18n/types';

interface BackToLoginProps {
  locale: Locale;
  dict: Dictionary;
}

/** The way back to signing in, under the forms for a forgotten password. */
export function BackToLogin({locale, dict}: BackToLoginProps) {
  return (
    <div className="text-muted-foreground mt-8 pb-4 text-center text-sm font-medium">
      <Link
        href={buildRoute(locale, ROUTES.AUTH.LOGIN)}
        className="text-primary font-bold transition-colors hover:underline">
        {dict.auth.backToLogin}
      </Link>
    </div>
  );
}
