'use client';

import React, {useId} from 'react';

import {CalendarIcon} from 'lucide-react';

import {DATE_FORMATS} from '@/constants/dateFormats';

import {cn} from '@/lib/utils';
import {formatKyivDate, toKyivDate} from '@/lib/utils/kyivTime';

import {buttonVariants} from '@/components/ui/button';
import {Calendar} from '@/components/ui/calendar';
import {Popover, PopoverContent, PopoverTrigger} from '@/components/ui/popover';

interface KyivDatePickerProps {
  /** A Kyiv date (`YYYY-MM-DD`), or an empty string before one is picked. */
  value: string;
  onChange: (date: string) => void;
  placeholder: string;
  /** The id of the picker's `<Label>`. */
  labelId: string;
  className?: string;
  'data-testid'?: string;
}

export function KyivDatePicker({
  value,
  onChange,
  placeholder,
  labelId,
  className,
  'data-testid': testId
}: KyivDatePickerProps) {
  const buttonId = useId();
  const selected = value ? toCalendarDay(value) : undefined;

  return (
    <Popover>
      <PopoverTrigger
        id={buttonId}
        // Names the button by its label and its own text: a label alone would hide the picked date.
        aria-labelledby={`${labelId} ${buttonId}`}
        data-testid={testId}
        className={cn(
          buttonVariants({variant: 'outline'}),
          'w-full justify-start text-left font-normal',
          !value && 'text-muted-foreground',
          className
        )}>
        <CalendarIcon className="mr-2 h-4 w-4" />
        {value ? formatKyivDate(value, DATE_FORMATS.DISPLAY_DATE_LONG) : <span>{placeholder}</span>}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          required
          today={toCalendarDay(toKyivDate(new Date()))}
          selected={selected}
          defaultMonth={selected}
          onSelect={day => onChange(fromCalendarDay(day))}
        />
      </PopoverContent>
    </Popover>
  );
}

// The calendar takes and gives a day as a `Date` at midnight in the browser's zone. It is not a
// real moment, so it must not leave this file: everything else works with the Kyiv date.

function toCalendarDay(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function fromCalendarDay(day: Date): string {
  const month = String(day.getMonth() + 1).padStart(2, '0');
  return `${day.getFullYear()}-${month}-${String(day.getDate()).padStart(2, '0')}`;
}
