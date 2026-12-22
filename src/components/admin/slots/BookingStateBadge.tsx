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
      return <Badge variant="success">{texts.confirmed}</Badge>;
    case 'cancelled':
      return <Badge variant="secondary">{texts.cancelledBy[state.by]}</Badge>;
  }
}
