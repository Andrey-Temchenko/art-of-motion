import React from 'react';

import type {Dictionary} from '@/lib/i18n/types';

import type {SlotState} from '@/services/types';

import {Badge} from '@/components/ui/badge';

type BadgeVariant = React.ComponentProps<typeof Badge>['variant'];

interface SlotStateBadgeProps {
  state: SlotState;
  dict: Dictionary;
}

const STATE_VIEW = {
  cancelled: {textKey: 'statusCancelled', variant: 'destructive'},
  started: {textKey: 'statusStarted', variant: 'secondary'},
  full: {textKey: 'statusFull', variant: 'warning'},
  bookable: {textKey: 'statusActive', variant: 'success'}
} as const satisfies Record<
  SlotState['kind'],
  {textKey: keyof Dictionary['admin']['slotDetailsPage']; variant: BadgeVariant}
>;

export function SlotStateBadge({state, dict}: SlotStateBadgeProps) {
  const {textKey, variant} = STATE_VIEW[state.kind];

  return <Badge variant={variant}>{dict.admin.slotDetailsPage[textKey]}</Badge>;
}
