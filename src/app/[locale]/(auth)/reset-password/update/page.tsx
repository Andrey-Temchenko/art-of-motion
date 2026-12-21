'use client';

import Link from 'next/link';
import {unstable_rethrow, useRouter} from 'next/navigation';
import React, {useState, useTransition} from 'react';

import {zodResolver} from '@hookform/resolvers/zod';
import {Eye, EyeOff} from 'lucide-react';
import {useForm} from 'react-hook-form';

import {buildRoute, getDefaultDashboardRoute, ROUTES} from '@/config/navigation';

import {updatePasswordSchema, type UpdatePasswordInput} from '@/lib/validators/auth';

import {useDictionary, useLocale} from '@/providers/dictionaryProvider';

import {setNewPasswordAction} from '@/actions/auth';

import {useAuthFormError} from '@/hooks/useAuthFormError';

import {Button} from '@/components/ui/button';
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@/components/ui/card';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';

export default function UpdatePasswordPage() {
  const router = useRouter();
  const dict = useDictionary();
  const locale = useLocale();
  const {getErrorMessage} = useAuthFormError();

  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isPending, startTransition] = useTransition();
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState<boolean>(false);

  const {
    register,
    handleSubmit,
    formState: {errors}
  } = useForm<UpdatePasswordInput>({
    resolver: zodResolver(updatePasswordSchema)
  });

  const onSubmit = (data: UpdatePasswordInput) => {
    setErrorMsg('');
    startTransition(async () => {
      try {
        const result = await setNewPasswordAction(data);
        if (result.success) {
          router.push(buildRoute(locale, getDefaultDashboardRoute(result.data)));
        } else {
          setErrorMsg(dict.actionErrors[result.error]);
        }
      } catch (err) {
        unstable_rethrow(err);
        console.error('New password error', err);
        setErrorMsg(dict.actionErrors.UNEXPECTED);
      }
    });
  };

  return (
    <Card className="border-border/50 bg-card w-full rounded-[2rem] p-2 shadow-2xl sm:p-4">
      <CardHeader className="space-y-3 pt-8 text-center">
        <CardTitle className="text-foreground text-3xl font-extrabold tracking-tight sm:text-4xl">
          {dict.auth.updatePassword}
        </CardTitle>
        <CardDescription className="text-muted-foreground text-base">{dict.auth.newPassword}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="mb-4 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="password" className="font-semibold">
              {dict.auth.newPassword}
            </Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder={dict.auth.passwordPlaceholder}
                aria-invalid={!!errors.password}
                {...register('password')}
                className="bg-background/50 focus-visible:ring-ring h-12 rounded-xl pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? dict.auth.hidePassword : dict.auth.showPassword}
                className="text-muted-foreground hover:text-foreground absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer transition-colors">
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
            {errors.password && (
              <p className="text-destructive text-sm font-medium">{getErrorMessage(errors.password.message)}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirmPassword" className="font-semibold">
              {dict.auth.confirmPassword}
            </Label>
            <div className="relative">
              <Input
                id="confirmPassword"
                type={showConfirmPassword ? 'text' : 'password'}
                placeholder={dict.auth.passwordPlaceholder}
                aria-invalid={!!errors.confirmPassword}
                {...register('confirmPassword')}
                className="bg-background/50 focus-visible:ring-ring h-12 rounded-xl pr-10"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                aria-label={showConfirmPassword ? dict.auth.hidePassword : dict.auth.showPassword}
                className="text-muted-foreground hover:text-foreground absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer transition-colors">
                {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
            {errors.confirmPassword && (
              <p className="text-destructive text-sm font-medium">{getErrorMessage(errors.confirmPassword.message)}</p>
            )}
          </div>
          {errorMsg && <p className="text-destructive text-center text-sm font-medium">{errorMsg}</p>}
          <div className="pt-2">
            <Button
              type="submit"
              className="bg-primary hover:bg-brand-balance text-primary-foreground h-14 w-full rounded-full text-lg font-bold shadow-lg transition-all duration-300"
              disabled={isPending}>
              {isPending ? '...' : dict.auth.updatePassword}
            </Button>
          </div>
        </form>

        <div className="text-muted-foreground mt-8 pb-4 text-center text-sm font-medium">
          <Link
            href={buildRoute(locale, ROUTES.AUTH.LOGIN)}
            className="text-primary font-bold transition-colors hover:underline">
            {dict.auth.backToLogin}
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
