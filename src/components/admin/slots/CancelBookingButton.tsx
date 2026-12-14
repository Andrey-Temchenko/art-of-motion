'use client';

import React, {useState, useTransition} from 'react';

import {toast} from 'sonner';

import type {Locale} from '@/lib/i18n/config';

import {useDictionary} from '@/providers/dictionaryProvider';

import {cancelBookingAction} from '@/actions/adminSlots';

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

interface CancelBookingButtonProps {
  bookingId: string;
  locale: Locale;
}

export function CancelBookingButton({bookingId, locale}: CancelBookingButtonProps) {
  const dictionary = useDictionary();
  const dict = dictionary.admin.slotDetailsPage;
  const [isPending, startTransition] = useTransition();
  const [isOpen, setIsOpen] = useState(false);

  const handleCancel = () => {
    startTransition(async () => {
      try {
        const result = await cancelBookingAction(bookingId, locale);
        if (result.success) {
          toast.success(result.message);
          setIsOpen(false);
        } else {
          toast.error(result.message);
        }
      } catch (err) {
        console.error('Cancel booking error', err);
        toast.error(dict.cancelBookingResult.failed);
      }
    });
  };

  return (
    <AlertDialog open={isOpen} onOpenChange={setIsOpen}>
      <AlertDialogTrigger render={<Button variant="destructive" size="sm" />}>{dict.cancelBooking}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{dict.cancelDialog.title}</AlertDialogTitle>
          <AlertDialogDescription>{dict.cancelDialog.desc}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setIsOpen(false)} disabled={isPending}>
            {dict.cancelDialog.back}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isPending}
            onClick={e => {
              e.preventDefault();
              handleCancel();
            }}>
            {isPending ? '...' : dict.cancelDialog.confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
