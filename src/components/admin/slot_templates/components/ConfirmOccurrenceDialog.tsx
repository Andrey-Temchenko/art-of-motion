'use client';

import {unstable_rethrow} from 'next/navigation';
import React, {useState, useTransition} from 'react';

import {toast} from 'sonner';

import {DATE_FORMATS} from '@/constants/dateFormats';

import {formatKyivDate} from '@/lib/utils/kyivTime';
import {getWorkoutLabel} from '@/lib/utils/workouts';

import {useDictionary} from '@/providers/dictionaryProvider';

import type {ProcessedUpcomingOccurrence} from '@/services/types';

import {confirmOccurrenceAction} from '@/actions/adminSlots';

import {Button} from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog';

interface ConfirmOccurrenceDialogProps {
  occurrence: ProcessedUpcomingOccurrence;
  locationLabel: string;
}

export function ConfirmOccurrenceDialog({occurrence, locationLabel}: ConfirmOccurrenceDialogProps) {
  const dictionary = useDictionary();
  const templatesDict = dictionary.admin.slotTemplatesPage;
  const dict = templatesDict.upcoming;
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const summary = [
    {label: dict.date, value: formatKyivDate(occurrence.occurrenceDate, DATE_FORMATS.DISPLAY_DATE_SHORT)},
    {label: dict.time, value: occurrence.start_time_local},
    {label: dict.workout, value: getWorkoutLabel(dictionary, occurrence.workout)},
    {label: dict.location, value: locationLabel},
    {label: dict.capacity, value: occurrence.max_capacity},
    {label: templatesDict.table.price, value: `${occurrence.price} ₴`},
    {label: templatesDict.form.cancellationDeadline, value: occurrence.cancellation_deadline_hours}
  ];

  const handleConfirm = () => {
    startTransition(async () => {
      try {
        const result = await confirmOccurrenceAction({
          templateId: occurrence.templateId,
          date: occurrence.occurrenceDate
        });

        if (result.success) {
          toast.success(dictionary.admin.slotsPage.actionResult.created);
          setOpen(false);
        } else {
          toast.error(dictionary.actionErrors[result.error]);
        }
      } catch (err) {
        unstable_rethrow(err);
        console.error('Confirm occurrence error', err);
        toast.error(dictionary.actionErrors.UNEXPECTED);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>{dict.confirm}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{dict.confirmTitle}</DialogTitle>
          <DialogDescription>{dict.confirmDesc}</DialogDescription>
        </DialogHeader>

        <dl className="bg-muted/50 space-y-2 rounded-md border p-3 text-sm">
          {summary.map(({label, value}) => (
            <div key={label} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ))}
        </dl>

        <DialogFooter>
          <Button onClick={handleConfirm} disabled={isPending}>
            {isPending ? dict.confirming : dict.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
