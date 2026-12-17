import React from 'react';

import type {Dictionary} from '@/lib/i18n/types';

import type {SlotState} from '@/services/types';

import {Badge} from '@/components/ui/badge';

interface SlotStateBadgeProps {
  state: SlotState;
  dict: Dictionary;
}

const STATE_VIEW = {
  cancelled: {text: 'statusCancelled', color: 'bg-red-100 text-red-700'},
  started: {text: 'statusStarted', color: 'bg-gray-100 text-gray-700'},
  full: {text: 'statusFull', color: 'bg-orange-100 text-orange-700'},
  bookable: {text: 'statusActive', color: 'bg-green-100 text-green-700'}
} as const satisfies Record<SlotState['kind'], {text: keyof Dictionary['admin']['slotDetailsPage']; color: string}>;

export function SlotStateBadge({state, dict}: SlotStateBadgeProps) {
  const {text, color} = STATE_VIEW[state.kind];

  return <Badge className={color}>{dict.admin.slotDetailsPage[text]}</Badge>;
}
