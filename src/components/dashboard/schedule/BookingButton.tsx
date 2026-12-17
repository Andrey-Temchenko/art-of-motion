'use client';

import React, {useTransition} from 'react';

import {toast} from 'sonner';

import {useClientDictionary} from '@/lib/i18n/useClientDictionary';

import type {Bookability} from '@/services/types';

import {bookSlotAction} from '@/actions/clientBookings';

import {Button} from '@/components/ui/button';

interface BookingButtonProps {
  slotId: string;
  bookability: Bookability;
}

export function BookingButton({slotId, bookability}: BookingButtonProps) {
  const [isPending, startTransition] = useTransition();
  const {dict} = useClientDictionary();
  const texts = dict.dashboardArea.booking;

  switch (bookability.kind) {
    case 'booked_by_you':
      return (
        <Button variant="secondary" disabled className="w-full">
          {texts.buttonBooked}
        </Button>
      );
    case 'full':
      return (
        <Button variant="destructive" disabled className="w-full">
          {texts.buttonFull}
        </Button>
      );
    case 'cancelled':
      return (
        <Button disabled className="w-full">
          {texts.buttonCancelled}
        </Button>
      );
    case 'not_bookable':
      return (
        <Button disabled className="w-full">
          {texts.buttonNotBookable}
        </Button>
      );
    case 'bookable':
      break;
  }

  const handleBook = () => {
    startTransition(async () => {
      try {
        const result = await bookSlotAction({slotId});
        if (result.success) {
          toast.success(texts.successBooked);
        } else {
          toast.error(dict.actionErrors[result.error]);
        }
      } catch (err) {
        console.error('Book slot error', err);
        toast.error(dict.actionErrors.UNEXPECTED);
      }
    });
  };

  return (
    <>
      {bookability.pastCancellationDeadline && (
        <p className="text-muted-foreground mb-2 text-center text-sm">{texts.warningPastCancellationDeadline}</p>
      )}
      <Button onClick={handleBook} disabled={isPending} className="w-full">
        {isPending ? texts.buttonBooking : texts.buttonBookNow}
      </Button>
    </>
  );
}
