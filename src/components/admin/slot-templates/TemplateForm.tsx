'use client';

import {unstable_rethrow} from 'next/navigation';
import React, {useState, useTransition} from 'react';

import {zodResolver} from '@hookform/resolvers/zod';
import {useForm, useWatch} from 'react-hook-form';
import {toast} from 'sonner';

import {DAY_OF_WEEK_VALUES} from '@/constants/dayOfWeek';
import type {ClubLocationType} from '@/constants/locations';
import {CLUB_LOCATION_VALUES} from '@/constants/locations';

import {toKyivDate} from '@/lib/utils/kyivTime';
import {getWorkoutLabel} from '@/lib/utils/workouts';
import type {SlotTemplateInput} from '@/lib/validators/slotTemplates';
import {slotTemplateSchema} from '@/lib/validators/slotTemplates';

import {useDictionary} from '@/providers/dictionaryProvider';

import {createSlotTemplateAction, updateSlotTemplateAction} from '@/actions/adminSlotTemplates';

import {KyivDatePicker} from '@/components/shared/KyivDatePicker';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select';

export type WorkoutTypeOption = {
  id: string;
  title: string;
  duration_minutes: number;
  default_price: number;
};

interface TemplateFormProps {
  workoutTypes: WorkoutTypeOption[];
  locationOptions: {value: string; label: string}[];
  templateId?: string;
  initialData?: SlotTemplateInput;
  onSuccess?: () => void;
}

export function TemplateForm({workoutTypes, locationOptions, templateId, initialData, onSuccess}: TemplateFormProps) {
  const dictionary = useDictionary();
  const dict = dictionary.admin.slotTemplatesPage.form;
  const successTexts = dictionary.admin.slotTemplatesPage.actionSuccess;
  const daysOfWeek = dictionary.admin.slotTemplatesPage.daysOfWeek as Record<string, string>;
  const [isPending, startTransition] = useTransition();

  const defaultLocation = locationOptions[0]?.value || CLUB_LOCATION_VALUES[0];

  const form = useForm<SlotTemplateInput>({
    resolver: zodResolver(slotTemplateSchema),
    defaultValues: initialData || {
      workout_type_id: '',
      location: defaultLocation as ClubLocationType,
      day_of_week: 1,
      start_time_local: '18:00',
      duration_minutes: 60,
      max_capacity: 1,
      price: 0,
      cancellation_deadline_hours: 24,
      recurrence_start_date: toKyivDate(new Date()),
      recurrence_end_date: null
    }
  });

  const watchWorkoutTypeId = useWatch({control: form.control, name: 'workout_type_id'});
  const chosenWorkoutType = workoutTypes.find(wt => wt.id === watchWorkoutTypeId);
  const watchLocation = useWatch({control: form.control, name: 'location'});
  const watchDayOfWeek = useWatch({control: form.control, name: 'day_of_week'});
  const watchStartDate = useWatch({control: form.control, name: 'recurrence_start_date'});

  const [startHour, setStartHour] = useState(initialData ? initialData.start_time_local.split(':')[0] : '18');
  const [startMinute, setStartMinute] = useState(initialData ? initialData.start_time_local.split(':')[1] : '00');
  const [isIndefinite, setIsIndefinite] = useState(initialData ? initialData.recurrence_end_date === null : true);

  // Kept apart from the form, so that it survives the indefinite checkbox.
  const [endDate, setEndDate] = useState(initialData?.recurrence_end_date ?? '');

  const handleWorkoutTypeChange = (id: string) => {
    form.setValue('workout_type_id', id, {shouldValidate: true});
    const wt = workoutTypes.find(w => w.id === id);
    if (wt) {
      form.setValue('price', wt.default_price, {shouldValidate: true});
      form.setValue('duration_minutes', wt.duration_minutes, {shouldValidate: true});
    }
  };

  const onSubmit = (template: SlotTemplateInput) => {
    startTransition(async () => {
      try {
        const result = templateId
          ? await updateSlotTemplateAction({templateId, template})
          : await createSlotTemplateAction(template);

        if (result.success) {
          toast.success(templateId ? successTexts.updated : successTexts.created);
          if (!templateId) form.reset();
          if (onSuccess) onSuccess();
        } else {
          toast.error(dictionary.actionErrors[result.error]);
        }
      } catch (err) {
        unstable_rethrow(err);
        console.error('Save template error', err);
        toast.error(dictionary.actionErrors.UNEXPECTED);
      }
    });
  };

  const hours = Array.from({length: 24}, (_, i) => i.toString().padStart(2, '0'));
  const minutes = ['00', '15', '30', '45'];

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      <div className="space-y-4">
        {/* Workout Type */}
        <div className="space-y-2">
          <Label>{dict.workoutType}</Label>
          <Select value={watchWorkoutTypeId || ''} onValueChange={v => v && handleWorkoutTypeChange(v as string)}>
            <SelectTrigger className="w-full">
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
            value={(watchLocation as string) || ''}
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
        </div>

        {/* Day of Week */}
        <div className="space-y-2">
          <Label>{dict.dayOfWeek}</Label>
          <Select
            value={watchDayOfWeek?.toString() || '1'}
            onValueChange={v => v && form.setValue('day_of_week', parseInt(v, 10), {shouldValidate: true})}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder={dict.selectDay}>{daysOfWeek[watchDayOfWeek?.toString() || '1']}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {DAY_OF_WEEK_VALUES.map(day => (
                <SelectItem key={day} value={day.toString()}>
                  {daysOfWeek[day.toString()]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Start Time */}
        <div className="space-y-2">
          <Label>{dict.startTime}</Label>
          <div className="flex items-center gap-2">
            <Select
              value={startHour}
              onValueChange={v => {
                if (!v) return;
                setStartHour(v as string);
                form.setValue('start_time_local', `${v}:${startMinute}`, {shouldValidate: true});
              }}>
              <SelectTrigger className="w-[80px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="min-w-[80px]">
                {hours.map(h => (
                  <SelectItem key={h} value={h}>
                    {h}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="font-bold">:</span>
            <Select
              value={startMinute}
              onValueChange={v => {
                if (!v) return;
                setStartMinute(v as string);
                form.setValue('start_time_local', `${startHour}:${v}`, {shouldValidate: true});
              }}>
              <SelectTrigger className="w-[80px]">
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

        {/* Duration */}
        <div className="space-y-2">
          <Label>{dict.duration}</Label>
          <Input type="number" min={1} {...form.register('duration_minutes', {valueAsNumber: true})} />
        </div>

        {/* Capacity */}
        <div className="space-y-2">
          <Label>{dict.capacity}</Label>
          <Input type="number" min={1} {...form.register('max_capacity', {valueAsNumber: true})} />
          {form.formState.errors.max_capacity && (
            <p className="text-destructive text-sm">{form.formState.errors.max_capacity.message}</p>
          )}
        </div>

        {/* Price */}
        <div className="space-y-2">
          <Label>{dict.price}</Label>
          <Input type="number" min={0} step="0.01" {...form.register('price', {valueAsNumber: true})} />
        </div>

        {/* Cancellation Deadline */}
        <div className="space-y-2">
          <Label>{dict.cancellationDeadline}</Label>
          <Input type="number" min={0} {...form.register('cancellation_deadline_hours', {valueAsNumber: true})} />
        </div>

        {/* Recurrence Start Date */}
        <div className="space-y-2">
          <Label id="template-form-start-date-label">{dict.recurrenceStart}</Label>
          <KyivDatePicker
            labelId="template-form-start-date-label"
            value={watchStartDate}
            onChange={date => form.setValue('recurrence_start_date', date, {shouldValidate: true})}
            placeholder={dict.pickDate}
          />
        </div>

        {/* Recurrence End Date */}
        <div className="space-y-2">
          <Label id="template-form-end-date-label">{dict.recurrenceEnd}</Label>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="indefinite-checkbox"
              checked={isIndefinite}
              onChange={e => {
                const checked = e.target.checked;
                setIsIndefinite(checked);
                if (checked) {
                  form.setValue('recurrence_end_date', null, {shouldValidate: true});
                } else if (endDate) {
                  form.setValue('recurrence_end_date', endDate, {shouldValidate: true});
                }
              }}
              className="h-4 w-4"
            />
            <label htmlFor="indefinite-checkbox" className="text-sm">
              {dict.indefiniteCheckbox}
            </label>
          </div>
          {!isIndefinite && (
            <KyivDatePicker
              labelId="template-form-end-date-label"
              value={endDate}
              onChange={date => {
                setEndDate(date);
                form.setValue('recurrence_end_date', date, {shouldValidate: true});
              }}
              placeholder={dict.pickDate}
            />
          )}
        </div>
      </div>

      <Button type="submit" disabled={isPending}>
        {templateId
          ? isPending
            ? dict.buttonSaving
            : dict.buttonSave
          : isPending
            ? dict.buttonCreating
            : dict.buttonCreate}
      </Button>
    </form>
  );
}
