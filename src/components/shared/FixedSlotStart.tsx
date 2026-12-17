import React, {useId} from 'react';

import {DATE_FORMATS} from '@/constants/dateFormats';

import {formatKyivDate} from '@/lib/utils/kyivTime';

import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';

interface FixedSlotStartProps {
  /** The Kyiv start, `YYYY-MM-DDTHH:mm`. */
  start: string;
  label: string;
  /** Why the start cannot be changed. */
  reason: string;
}

/** The start of a slot that can no longer be moved. It stays focusable, so that a screen reader reaches the reason. */
export function FixedSlotStart({start, label, reason}: FixedSlotStartProps) {
  const id = useId();
  const reasonId = `${id}-reason`;
  const [date, time] = start.split('T');

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        readOnly
        value={`${formatKyivDate(date, DATE_FORMATS.DISPLAY_DATE_SHORT)} ${time}`}
        aria-describedby={reasonId}
        className="bg-muted text-muted-foreground"
        data-testid="slot-form-fixed-start"
      />
      <p id={reasonId} className="text-muted-foreground text-sm">
        {reason}
      </p>
    </div>
  );
}
