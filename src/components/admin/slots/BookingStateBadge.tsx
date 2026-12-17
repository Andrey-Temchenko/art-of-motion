import React from 'react';

import type {Dictionary} from '@/lib/i18n/types';

import type {BookingState} from '@/services/types';

import {Badge} from '@/components/ui/badge';

interface BookingStateBadgeProps {
  state: BookingState;
  dict: Dictionary;
}

export function BookingStateBadge({state, dict}: BookingStateBadgeProps) {
  const texts = dict.admin.slotDetailsPage.bookingStates;

  switch (state.kind) {
    case 'confirmed':
      return <Badge className="bg-green-100 text-green-700">{texts.confirmed}</Badge>;
    case 'cancelled':
      return <Badge className="bg-gray-100 text-gray-700">{texts.cancelledBy[state.by]}</Badge>;
  }
}
