import type {Metadata} from 'next';
import React, {Suspense} from 'react';

import type {Locale} from '@/lib/i18n/config';
import {getDictionary} from '@/lib/i18n/getDictionary';

import {AuthCard} from '@/components/auth/AuthCard';
import {AuthFormSkeleton} from '@/components/auth/AuthFormSkeleton';
import {LoginForm} from '@/components/auth/LoginForm';

interface LoginPageProps {
  params: Promise<{locale: Locale}>;
}

export async function generateMetadata({params}: LoginPageProps): Promise<Metadata> {
  const {locale} = await params;
  const dict = await getDictionary(locale);

  return {title: dict.auth.login};
}

export default async function LoginPage({params}: LoginPageProps) {
  const {locale} = await params;
  const dict = await getDictionary(locale);

  return (
    <AuthCard title={dict.auth.login} description={dict.auth.haveAccount}>
      <Suspense fallback={<AuthFormSkeleton fields={2} hasGoogleSignIn />}>
        <LoginForm />
      </Suspense>
    </AuthCard>
  );
}
