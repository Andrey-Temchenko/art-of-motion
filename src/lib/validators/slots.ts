import {z} from 'zod';

import {CLUB_LOCATION_VALUES} from '@/constants/locations';

import {isKyivStart} from '@/lib/utils/kyivTime';

export const slotSchema = z.object({
  workout_type_id: z.uuid({message: 'Invalid workout type'}),
  location: z.enum(CLUB_LOCATION_VALUES),
  /** The start in Kyiv time, `YYYY-MM-DDTHH:mm`. The server works out the exact moments. */
  kyiv_start: z.string().refine(isKyivStart, {message: 'Invalid start time'}),
  duration_minutes: z.number().int().min(1, {message: 'Duration must be at least 1 minute'}),
  max_capacity: z.number().int().min(1, {message: 'Capacity must be at least 1'}),
  price: z.number().min(0, {message: 'Price cannot be negative'}),
  cancellation_deadline_hours: z.number().int().min(0, {message: 'Deadline cannot be negative'}),
  slot_template_id: z.uuid().optional()
});

/** @deprecated Use `slotSchema` instead - this schema is used for both create and edit. */
export const createSlotSchema = slotSchema;

export type CreateSlotInput = z.infer<typeof slotSchema>;
