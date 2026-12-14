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
  const {dict, locale} = useClientDictionary();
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
      const formData = new FormData();
      formData.append('slot_id', slotId);
      formData.append('locale', locale);

      const result = await bookSlotAction({success: false}, formData);
      if (result.success) {
        toast.success(result.message);
      } else {
        toast.error(result.message || texts.errorGeneric);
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
