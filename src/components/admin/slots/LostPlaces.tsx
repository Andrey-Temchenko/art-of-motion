import React from 'react';

import type {Dictionary} from '@/lib/i18n/types';

import type {ProcessedAdminBooking} from '@/services/types';

import {CopyEmailsButton} from '@/components/admin/slots/CopyEmailsButton';

interface LostPlacesProps {
  /** The bookings cancelled together with the slot. */
  bookings: ProcessedAdminBooking[];
  dict: Dictionary;
}

/** Whom the admin has to warn about a cancelled slot; nothing when nobody lost a place. */
export function LostPlaces({bookings, dict}: LostPlacesProps) {
  if (bookings.length === 0) return null;

  const texts = dict.admin.slotDetailsPage.lostPlaces;
  const emails = bookings.flatMap(booking => booking.clientEmail ?? []);

  return (
    <section
      aria-labelledby="lost-places-title"
      data-testid="lost-places"
      className="bg-card text-card-foreground space-y-4 rounded-xl border p-6 shadow">
      <div className="space-y-1">
        <h2 id="lost-places-title" className="text-xl font-semibold">
          {texts.title.replace('{count}', String(bookings.length))}
        </h2>
        <p className="text-muted-foreground text-sm">{texts.desc}</p>
      </div>
      <ul className="space-y-2 text-sm">
        {bookings.map(booking => (
          <li key={booking.id} className="flex flex-wrap justify-between gap-x-4">
            <span className="font-medium">{booking.clientName || '-'}</span>
            <span className="text-muted-foreground break-all">{booking.clientEmail ?? texts.noEmail}</span>
          </li>
        ))}
      </ul>
      {emails.length > 0 && <CopyEmailsButton emails={emails} />}
    </section>
  );
}
