import React from 'react';

import {DATE_FORMATS} from '@/constants/dateFormats';

import type {Locale} from '@/lib/i18n/config';
import type {getDictionary} from '@/lib/i18n/getDictionary';
import {formatKyivMoment} from '@/lib/utils/kyivTime';
import {getLocationLabel} from '@/lib/utils/locations';

import type {ProcessedClientBooking} from '@/services/types';

import {MyBookingAction} from '@/components/dashboard/my_bookings/MyBookingAction';
import {BookingCard} from '@/components/shared/BookingCard';

export interface BookingsListProps {
  bookings: ProcessedClientBooking[];
  dict: Awaited<ReturnType<typeof getDictionary>>;
  locale: Locale;
}

export function BookingsList({bookings, dict, locale}: BookingsListProps) {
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
            dateLabel={formatKyivMoment(booking.slot.start_time, DATE_FORMATS.DAY_MONTH, locale)}>
            <div className="mt-4">
              <MyBookingAction bookingId={booking.id} cancelability={booking.cancelability} />
            </div>
          </BookingCard>
        );
      })}
    </>
  );
}
