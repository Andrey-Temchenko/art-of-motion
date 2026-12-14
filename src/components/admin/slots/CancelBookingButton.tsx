'use client';

import React, {useState, useTransition} from 'react';

import {toast} from 'sonner';

import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';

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
}

export function CancelBookingButton({bookingId}: CancelBookingButtonProps) {
  const dictionary = useDictionary();
  const dict = dictionary.admin.slotDetailsPage;
  const resultTexts = dict.cancelBookingResult;
  const successTexts = {
    [BOOKING_OUTCOME.CANCELLED]: resultTexts.cancelled,
    [BOOKING_OUTCOME.ALREADY_CANCELLED]: resultTexts.alreadyCancelled
  };
  const errorTexts = {
    ...dictionary.actionErrors,
    [BOOKING_OUTCOME.STARTED]: resultTexts.started,
    [BOOKING_OUTCOME.NOT_FOUND]: resultTexts.notFound
  };
  const [isPending, startTransition] = useTransition();
  const [isOpen, setIsOpen] = useState(false);

  const handleCancel = () => {
    startTransition(async () => {
      try {
        const result = await cancelBookingAction({bookingId});
        if (result.success) {
          toast.success(successTexts[result.data]);
          setIsOpen(false);
        } else {
          toast.error(errorTexts[result.error]);
        }
      } catch (err) {
        console.error('Cancel booking error', err);
        toast.error(dictionary.actionErrors.UNEXPECTED);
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
