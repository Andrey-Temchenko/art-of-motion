import type {Metadata} from 'next';
import React from 'react';

import type {Locale} from '@/lib/i18n/config';
import {getDictionary} from '@/lib/i18n/getDictionary';

import {AuthCard} from '@/components/auth/AuthCard';
import {BackToLogin} from '@/components/auth/BackToLogin';
import {UpdatePasswordForm} from '@/components/auth/UpdatePasswordForm';

interface UpdatePasswordPageProps {
  params: Promise<{locale: Locale}>;
}

export async function generateMetadata({params}: UpdatePasswordPageProps): Promise<Metadata> {
  const {locale} = await params;
  const dict = await getDictionary(locale);

  return {title: dict.auth.updatePassword};
}

export default async function UpdatePasswordPage({params}: UpdatePasswordPageProps) {
  const {locale} = await params;
  const dict = await getDictionary(locale);

  return (
    <AuthCard title={dict.auth.updatePassword} description={dict.auth.newPassword}>
      <UpdatePasswordForm />
      <BackToLogin locale={locale} dict={dict} />
    </AuthCard>
  );
}
