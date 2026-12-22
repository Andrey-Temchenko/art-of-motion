import type {Metadata} from 'next';
import React, {Suspense} from 'react';

import type {Locale} from '@/lib/i18n/config';
import {getDictionary} from '@/lib/i18n/getDictionary';

import {AuthCard} from '@/components/auth/AuthCard';
import {AuthFormSkeleton} from '@/components/auth/AuthFormSkeleton';
import {BackToLogin} from '@/components/auth/BackToLogin';
import {ResetPasswordForm} from '@/components/auth/ResetPasswordForm';

interface ResetPasswordPageProps {
  params: Promise<{locale: Locale}>;
}

export async function generateMetadata({params}: ResetPasswordPageProps): Promise<Metadata> {
  const {locale} = await params;
  const dict = await getDictionary(locale);

  return {title: dict.auth.resetPassword};
}

export default async function ResetPasswordPage({params}: ResetPasswordPageProps) {
  const {locale} = await params;
  const dict = await getDictionary(locale);

  return (
    <AuthCard title={dict.auth.resetPassword} description={dict.auth.resetPasswordDesc}>
      <Suspense fallback={<AuthFormSkeleton fields={1} />}>
        <ResetPasswordForm />
      </Suspense>
      <BackToLogin locale={locale} dict={dict} />
    </AuthCard>
  );
}
