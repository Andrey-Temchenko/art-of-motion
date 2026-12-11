import React from 'react';

import {DATE_FORMATS} from '@/constants/dateFormats';

import type {getDictionary} from '@/lib/i18n/getDictionary';
import type {getDateFnsLocale} from '@/lib/utils/date';
import {getLocationLabel} from '@/lib/utils/locations';
import {formatKyivTime} from '@/lib/utils/timezone';

import type {ProcessedClientBooking} from '@/services/types';

import {MyBookingAction} from '@/components/dashboard/my_bookings/MyBookingAction';
import {BookingCard} from '@/components/shared/BookingCard';

export interface BookingsListProps {
  bookings: ProcessedClientBooking[];
  dict: Awaited<ReturnType<typeof getDictionary>>;
  dateFnsLocale: ReturnType<typeof getDateFnsLocale>;
}

export function BookingsList({bookings, dict, dateFnsLocale}: BookingsListProps) {
  return (
    <>
      {bookings.map(booking => {
        const localizedTitle =
          (dict.workouts as Record<string, string>)[booking.slot.workout_title_key] || booking.slot.workout_title_key;
        const locationLabel = getLocationLabel(dict, booking.slot.location);

        return (
          <BookingCard
            key={booking.id}
            localizedTitle={localizedTitle}
            startTime={booking.slot.start_time}
            locationLabel={locationLabel}
            price={booking.slot.price}
            currencyLabel={dict.dashboardArea.schedulePage.currency}
            dateLabel={formatKyivTime(booking.slot.start_time, DATE_FORMATS.DAY_MONTH, {locale: dateFnsLocale})}>
            <div className="mt-4">
              <MyBookingAction
                bookingId={booking.id}
                status={booking.status}
                cancellationDeadlineHours={booking.slot.cancellation_deadline_hours}
                startTime={booking.slot.start_time}
              />
            </div>
          </BookingCard>
        );
      })}
    </>
  );
}
