'use client';

import {unstable_rethrow} from 'next/navigation';
import React, {useState, useTransition} from 'react';

import {zodResolver} from '@hookform/resolvers/zod';
import {useForm, useWatch} from 'react-hook-form';
import {toast} from 'sonner';

import type {ClubLocationType} from '@/constants/locations';
import {CLUB_LOCATION_VALUES} from '@/constants/locations';

import {getWorkoutLabel} from '@/lib/utils/workouts';
import type {CreateSlotInput} from '@/lib/validators/slots';
import {createSlotSchema} from '@/lib/validators/slots';

import {useDictionary} from '@/providers/dictionaryProvider';

import {createSlotAction, editSlotAction} from '@/actions/adminSlots';

import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select';

import {FixedSlotStart} from './FixedSlotStart';
import {KyivDatePicker} from './KyivDatePicker';

export type WorkoutType = {
  id: string;
  title: string;
  duration_minutes: number;
  default_price: number;
};

const HOURS = Array.from({length: 24}, (_, i) => i.toString().padStart(2, '0'));
const QUARTERS = ['00', '15', '30', '45'];
const DEFAULT_TIME = '18:00';

interface SlotFormProps {
  workoutTypes: WorkoutType[];
  locationOptions: {value: string; label: string}[];
  slotId?: string;
  initialData?: CreateSlotInput;
  /** The Kyiv start of a slot that can no longer be moved: shown read-only, and the only one sent. */
  fixedStart?: string;
  onSuccess?: () => void;
}

export function SlotForm({workoutTypes, locationOptions, slotId, initialData, fixedStart, onSuccess}: SlotFormProps) {
  const dictionary = useDictionary();
  const dict = dictionary.admin.slotsPage.form;
  const resultTexts = dictionary.admin.slotsPage.actionResult;
  const errorTexts = {
    ...dictionary.actionErrors,
    NOT_FOUND: resultTexts.notFound,
    STARTED: resultTexts.startedCannotMove
  };
  const [isPending, startTransition] = useTransition();

  const defaultLocation = locationOptions[0]?.value || CLUB_LOCATION_VALUES[0];

  const form = useForm<CreateSlotInput>({
    resolver: zodResolver(createSlotSchema),
    defaultValues: initialData || {
      workout_type_id: '',
      location: defaultLocation as ClubLocationType,
      max_capacity: 1,
      price: 0,
      kyiv_start: '',
      duration_minutes: 60,
      cancellation_deadline_hours: 24
    }
  });

  const watchWorkoutTypeId = useWatch({control: form.control, name: 'workout_type_id'});
  const chosenWorkoutType = workoutTypes.find(wt => wt.id === watchWorkoutTypeId);
  const watchLocation = useWatch({control: form.control, name: 'location'});

  // The Kyiv date and time of the start. A new slot has a time before it has a date.
  const [initialDate = '', initialTime = DEFAULT_TIME] = initialData?.kyiv_start.split('T') ?? [];
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [hour, minute] = time.split(':');
  // A start off the quarter of an hour keeps its minute among the options.
  const minutes = [...new Set([...QUARTERS, initialTime.slice(-2)])].sort();

  const changeStart = (newDate: string, newTime: string) => {
    setDate(newDate);
    setTime(newTime);
    if (newDate) form.setValue('kyiv_start', `${newDate}T${newTime}`, {shouldValidate: true});
  };

  // When workout type changes, we pre-fill price and duration
  const handleWorkoutTypeChange = (id: string) => {
    form.setValue('workout_type_id', id, {shouldValidate: true});
    const wt = workoutTypes.find(w => w.id === id);
    if (wt) {
      form.setValue('price', wt.default_price, {shouldValidate: true});
      form.setValue('duration_minutes', wt.duration_minutes, {shouldValidate: true});
    }
  };

  const onSubmit = (values: CreateSlotInput) => {
    // The slot may have started while the form was open, after the admin had picked another start.
    const slot = fixedStart ? {...values, kyiv_start: fixedStart} : values;

    startTransition(async () => {
      try {
        const result = slotId ? await editSlotAction({slotId, slot}) : await createSlotAction(slot);

        if (result.success) {
          toast.success(slotId ? resultTexts.updated : resultTexts.created);
          if (!slotId) {
            form.reset();
            setDate(initialDate);
            setTime(initialTime);
          }
          if (onSuccess) onSuccess();
        } else {
          toast.error(errorTexts[result.error]);
        }
      } catch (err) {
        unstable_rethrow(err);
        console.error('Save slot error', err);
        toast.error(errorTexts.UNEXPECTED);
      }
    });
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      <div className="space-y-4">
        {/* Workout Type */}
        <div className="space-y-2">
          <Label>{dict.workoutType}</Label>
          <Select value={watchWorkoutTypeId || ''} onValueChange={v => v && handleWorkoutTypeChange(v as string)}>
            <SelectTrigger className="w-full" data-testid="slot-form-workout-type">
              <SelectValue placeholder={dict.selectWorkout}>
                {chosenWorkoutType && getWorkoutLabel(dictionary, chosenWorkoutType.title)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {workoutTypes.map(wt => (
                <SelectItem key={wt.id} value={wt.id}>
                  {getWorkoutLabel(dictionary, wt.title)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {form.formState.errors.workout_type_id && (
            <p className="text-destructive text-sm">{form.formState.errors.workout_type_id.message}</p>
          )}
        </div>

        {/* Location */}
        <div className="space-y-2">
          <Label>{dict.location}</Label>
          <Select
            value={watchLocation || ''}
            onValueChange={v => v && form.setValue('location', v as ClubLocationType, {shouldValidate: true})}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder={dict.selectLocation}>
                {watchLocation ? locationOptions.find(o => o.value === watchLocation)?.label : undefined}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {locationOptions.map(loc => (
                <SelectItem key={loc.value} value={loc.value}>
                  {loc.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {form.formState.errors.location && (
            <p className="text-destructive text-sm">{form.formState.errors.location.message}</p>
          )}
        </div>

        {/* Date and Time Picker */}
        {fixedStart ? (
          <FixedSlotStart start={fixedStart} label={dict.dateTime} reason={resultTexts.startedCannotMove} />
        ) : (
          <div className="space-y-2">
            <Label id="slot-form-date-label">{dict.dateTime}</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <KyivDatePicker
                data-testid="slot-form-date"
                labelId="slot-form-date-label"
                value={date}
                onChange={newDate => changeStart(newDate, time)}
                placeholder={dict.pickDate}
                className="sm:w-auto sm:flex-1"
              />

              <div className="flex items-center gap-2">
                <Select value={hour} onValueChange={v => v && changeStart(date, `${v}:${minute}`)}>
                  <SelectTrigger className="w-[80px]" data-testid="slot-form-hour">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="min-w-[80px]">
                    {HOURS.map(h => (
                      <SelectItem key={h} value={h}>
                        {h}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="font-bold">:</span>
                <Select value={minute} onValueChange={v => v && changeStart(date, `${hour}:${v}`)}>
                  <SelectTrigger className="w-[80px]" data-testid="slot-form-minute">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="min-w-[80px]">
                    {minutes.map(m => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {form.formState.errors.kyiv_start && <p className="text-destructive text-sm">{dict.dateRequired}</p>}
          </div>
        )}
        {/* Duration */}
        <div className="space-y-2">
          <Label htmlFor="slot-form-duration">{dict.duration}</Label>
          <Input
            id="slot-form-duration"
            type="number"
            min={1}
            {...form.register('duration_minutes', {valueAsNumber: true})}
          />
          {form.formState.errors.duration_minutes && <p className="text-destructive text-sm">{dict.durationInvalid}</p>}
        </div>

        {/* Capacity */}
        <div className="space-y-2">
          <Label>{dict.capacity}</Label>
          <Input
            type="number"
            min={1}
            data-testid="slot-form-capacity"
            {...form.register('max_capacity', {valueAsNumber: true})}
          />
          {form.formState.errors.max_capacity && (
            <p className="text-destructive text-sm">{form.formState.errors.max_capacity.message}</p>
          )}
        </div>

        {/* Price */}
        <div className="space-y-2">
          <Label>{dict.price}</Label>
          <Input type="number" min={0} step="0.01" {...form.register('price', {valueAsNumber: true})} />
          {form.formState.errors.price && (
            <p className="text-destructive text-sm">{form.formState.errors.price.message}</p>
          )}
        </div>

        {/* Cancellation Deadline */}
        <div className="space-y-2">
          <Label htmlFor="slot-form-cancellation-deadline">{dict.cancellationDeadline}</Label>
          <Input
            id="slot-form-cancellation-deadline"
            type="number"
            min={0}
            {...form.register('cancellation_deadline_hours', {valueAsNumber: true})}
          />
          {form.formState.errors.cancellation_deadline_hours && (
            <p className="text-destructive text-sm">{dict.cancellationDeadlineInvalid}</p>
          )}
        </div>
      </div>

      <Button type="submit" disabled={isPending} data-testid="slot-form-submit-btn">
        {slotId
          ? isPending
            ? dictionary.admin.slotDetailsPage.editDialog.saving
            : dictionary.admin.slotDetailsPage.editDialog.save
          : isPending
            ? dict.buttonCreating
            : dict.buttonCreate}
      </Button>
    </form>
  );
}
