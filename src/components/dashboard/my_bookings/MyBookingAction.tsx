'use client';

import React, {useState, useTransition} from 'react';

import {toast} from 'sonner';

import {DATE_FORMATS} from '@/constants/dateFormats';

import {useClientDictionary} from '@/lib/i18n/useClientDictionary';
import {getDateFnsLocale} from '@/lib/utils/date';
import {formatKyivTime} from '@/lib/utils/timezone';

import type {Cancelability} from '@/services/types';

import {cancelBookingAction} from '@/actions/clientBookings';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/components/ui/alert-dialog';
import {Button} from '@/components/ui/button';

interface MyBookingActionProps {
  bookingId: string;
  cancelability: Cancelability;
}

export function MyBookingAction({bookingId, cancelability}: MyBookingActionProps) {
  const {dict, locale} = useClientDictionary();
  const [isPending, startTransition] = useTransition();
  const [isOpen, setIsOpen] = useState(false);
  const texts = dict.dashboardArea.myBookingsPage;
  // A client's booking whose slot has started is past its cancellation deadline as well.
  const errorTexts = {...dict.actionErrors, STARTED: dict.actionErrors.PAST_DEADLINE};

  switch (cancelability.kind) {
    case 'cancelled':
      return (
        <div className="bg-muted text-muted-foreground w-full rounded-md py-2 text-center text-sm font-medium">
          {texts.badges.cancelled}
        </div>
      );
    case 'started':
      return (
        <div className="bg-primary/10 text-primary w-full rounded-md py-2 text-center text-sm font-medium">
          {texts.badges.started}
        </div>
      );
    case 'past_deadline':
      return (
        <div className="text-muted-foreground w-full py-2 text-center text-sm">
          {texts.pastDeadline.replace('{hours}', String(cancelability.deadlineHours))}
        </div>
      );
    case 'cancellable':
      break;
  }

  const until = formatKyivTime(cancelability.until, DATE_FORMATS.DAY_MONTH_TIME, {locale: getDateFnsLocale(locale)});

  const handleCancel = () => {
    startTransition(async () => {
      try {
        const result = await cancelBookingAction({bookingId});
        if (result.success) {
          // The same confirmation whether this click cancelled it or it was already cancelled.
          toast.success(dict.dashboardArea.booking.successCancelled);
          setIsOpen(false);
        } else {
          toast.error(errorTexts[result.error]);
        }
      } catch (err) {
        console.error('Cancel booking error', err);
        toast.error(dict.actionErrors.UNEXPECTED);
      }
    });
  };

  return (
    <>
      <p className="text-muted-foreground mb-2 text-center text-sm">
        {texts.cancellableUntil.replace('{date}', until)}
      </p>
      <AlertDialog open={isOpen} onOpenChange={setIsOpen}>
        <AlertDialogTrigger
          data-testid="cancel-booking-btn"
          render={<Button variant="destructive" className="w-full" />}>
          {texts.cancelButton}
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle data-testid="cancel-dialog-title">{texts.cancelDialog.title}</AlertDialogTitle>
            <AlertDialogDescription data-testid="cancel-dialog-desc">{texts.cancelDialog.desc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              data-testid="cancel-dialog-back-btn"
              onClick={() => setIsOpen(false)}
              disabled={isPending}>
              {texts.cancelDialog.back}
            </AlertDialogCancel>
            <AlertDialogAction
              data-testid="cancel-dialog-confirm-btn"
              variant="destructive"
              onClick={e => {
                e.preventDefault();
                handleCancel();
              }}
              disabled={isPending}>
              {isPending ? '...' : texts.cancelDialog.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
