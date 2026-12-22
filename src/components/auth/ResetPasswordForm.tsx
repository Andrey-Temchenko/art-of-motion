'use client';

import React, {useState, useTransition} from 'react';

import {zodResolver} from '@hookform/resolvers/zod';
import {useForm} from 'react-hook-form';

import {AUTH_FAILURE} from '@/constants/authFailure';

import {resetPasswordSchema, type ResetPasswordInput} from '@/lib/validators/auth';

import {useDictionary} from '@/providers/dictionaryProvider';

import {requestPasswordResetAction} from '@/actions/auth';

import {useAuthError} from '@/hooks/useAuthError';
import {useAuthFormError} from '@/hooks/useAuthFormError';

import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';

/** Asks for a password reset link. Reads the address: render it inside `<Suspense>`. */
export function ResetPasswordForm() {
  const dict = useDictionary();
  const {getErrorMessage} = useAuthFormError();

  const {errorMsg, setErrorMsg} = useAuthError(AUTH_FAILURE.RESET_LINK_INVALID);

  const [successMsg, setSuccessMsg] = useState<string>('');
  const [isPending, startTransition] = useTransition();

  const {
    register,
    handleSubmit,
    formState: {errors}
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema)
  });

  const onSubmit = (data: ResetPasswordInput) => {
    setErrorMsg('');
    setSuccessMsg('');
    startTransition(async () => {
      try {
        const result = await requestPasswordResetAction(data);
        if (result.success) {
          setSuccessMsg(dict.auth.resetPasswordSuccess);
        } else {
          setErrorMsg(dict.actionErrors[result.error]);
        }
      } catch (err) {
        console.error('Password reset request error', err);
        setErrorMsg(dict.actionErrors.UNEXPECTED);
      }
    });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mb-4 space-y-4">
      <div className="space-y-2">
        <Label htmlFor="email" className="font-semibold">
          {dict.auth.email}
        </Label>
        <Input
          id="email"
          type="email"
          placeholder={dict.auth.emailPlaceholder}
          aria-invalid={!!errors.email}
          {...register('email')}
          className="bg-background/50 focus-visible:ring-ring h-12 rounded-xl"
        />
        {errors.email && (
          <p className="text-destructive text-sm font-medium">{getErrorMessage(errors.email.message)}</p>
        )}
      </div>
      {errorMsg && (
        <p data-testid="reset-password-error" className="text-destructive text-center text-sm font-medium">
          {errorMsg}
        </p>
      )}
      {successMsg && <p className="text-success text-center text-sm font-medium">{successMsg}</p>}
      <div className="pt-2">
        <Button
          type="submit"
          className="bg-primary hover:bg-brand-balance text-primary-foreground h-14 w-full rounded-full text-lg font-bold shadow-lg transition-all duration-300"
          disabled={isPending}>
          {isPending ? '...' : dict.auth.resetPassword}
        </Button>
      </div>
    </form>
  );
}
