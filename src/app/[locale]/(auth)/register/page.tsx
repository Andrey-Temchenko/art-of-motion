import type {Metadata} from 'next';
import React, {Suspense} from 'react';

import type {Locale} from '@/lib/i18n/config';
import {getDictionary} from '@/lib/i18n/getDictionary';

import {AuthCard} from '@/components/auth/AuthCard';
import {AuthFormSkeleton} from '@/components/auth/AuthFormSkeleton';
import {RegisterForm} from '@/components/auth/RegisterForm';

interface RegisterPageProps {
  params: Promise<{locale: Locale}>;
}

export async function generateMetadata({params}: RegisterPageProps): Promise<Metadata> {
  const {locale} = await params;
  const dict = await getDictionary(locale);

  return {title: dict.auth.register};
}

export default async function RegisterPage({params}: RegisterPageProps) {
  const {locale} = await params;
  const dict = await getDictionary(locale);

  return (
    <AuthCard title={dict.auth.register} description={dict.auth.noAccount}>
      <Suspense fallback={<AuthFormSkeleton fields={3} hasGoogleSignIn />}>
        <RegisterForm />
      </Suspense>
    </AuthCard>
  );
}
