import type {QueryData, SupabaseClient, User} from '@supabase/supabase-js';

import type {DayOfWeekType} from '@/constants/dayOfWeek';
import type {ClubLocationType} from '@/constants/locations';
import type {SlotStatusType} from '@/constants/slotStatus';

import type {Database} from '@/types/database.types';

import {createAdminClient} from '@/lib/supabase/admin';
import type {Profile, UserRole} from '@/lib/supabase/types';

import type {clientBookingsListQuery} from './bookingRepository';
import type {adminSlotsListQuery, scheduleSlotsListQuery} from './slotRepository';

export interface RawDashboardKpis {
  total_clients: number | null;
  active_bookings: number | null;
  upcoming_slots: number | null;
  revenue_estimate: number | null;
}

export interface RawBookingsVolume {
  week_start: string | null;
  bookings_count: number | null;
}

export interface RawWorkoutPopularity {
  title: string | null;
  bookings_count: number | null;
}

export interface RawDashboardStats {
  kpis: RawDashboardKpis;
  volume: RawBookingsVolume[];
  popularity: RawWorkoutPopularity[];
}

export interface RawAdminClientData {
  client_id: string | null;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  total_bookings: number | null;
  sessions_attended: number | null;
  upcoming_bookings: number | null;
  cancelled_bookings: number | null;
  last_booking_at: string | null;
}

export interface CreateSlotData {
  workout_type_id: string;
  location: ClubLocationType;
  start_time: string; // ISO string
  end_time: string; // ISO string
  max_capacity: number;
  price: number;
  status: SlotStatusType;
  cancellation_deadline_hours: number;
  /** The template and its Kyiv date (`YYYY-MM-DD`) that the slot is created for; none for a slot made by hand. */
  occurrence?: OccurrenceKey;
}

/** One day of one template. */
export interface OccurrenceKey {
  slot_template_id: string;
  occurrence_date: string;
}

/** An edit never changes which occurrence the slot was created for. */
export type UpdateSlotData = Partial<Omit<CreateSlotData, 'occurrence'>>;

export type WorkoutType = Database['public']['Tables']['workout_types']['Row'];

export type RawSlotData = QueryData<ReturnType<typeof adminSlotsListQuery>>[number];
export type RawScheduleSlotData = QueryData<ReturnType<typeof scheduleSlotsListQuery>>[number];
export type RawBookingData = QueryData<ReturnType<typeof clientBookingsListQuery>>[number];

export interface IAdminRepository {
  getAdminDashboardStats(): Promise<RawDashboardStats>;
  getAdminClientsList(): Promise<RawAdminClientData[]>;
}

/**
 * What book_slot and cancel_booking answer: the outcome, plus the notification details when something
 * changed; cancel_booking also says whether an admin cancelled.
 */
export type RawBookingResult = Database['public']['CompositeTypes']['booking_result'];

export interface EmailCredentials {
  email: string;
  password: string;
}

export interface RegistrationData extends EmailCredentials {
  fullName: string;
}

/** When Supabase refuses or fails, every method throws its error unchanged. */
export interface IAuthRepository {
  signInWithPassword(credentials: EmailCredentials): Promise<User>;
  /** Creates the account and, as the project asks for no email confirmation, signs the person in. */
  signUp(registration: RegistrationData): Promise<User>;
  /** Google's address, where the person signs in; from there they come back to `returnTo`. */
  getGoogleSignInUrl(returnTo: string): Promise<string>;
  /** Opens the session for a one-time code from Google or a reset link; works only in the browser that asked for it. */
  exchangeCode(code: string): Promise<User>;
  /** Emails a link that leads to `returnTo` with a one-time code. An email without an account is not an error. */
  sendPasswordResetEmail(email: string, returnTo: string): Promise<void>;
  /** Changes the password of the person whose session this is. */
  updatePassword(password: string): Promise<void>;
  /** Ends the session on this device only; the person's other sessions stay. */
  signOut(): Promise<void>;
}

export interface IBookingRepository {
  bookSlot(slotId: string): Promise<RawBookingResult>;
  cancelBooking(bookingId: string): Promise<RawBookingResult>;
  getClientBookingsList(userId: string): Promise<RawBookingData[]>;
}

export interface IProfileRepository {
  getProfileById(userId: string): Promise<Profile | null>;
  getProfileRoleById(userId: string): Promise<UserRole>;
}

export interface ISlotRepository {
  findOverlappingSlots(startTime: string, endTime: string, excludeSlotId?: string): Promise<{id: string}[]>;
  insertSlot(slotData: CreateSlotData): Promise<void>;
  updateSlotStatus(slotId: string, status: SlotStatusType): Promise<void>;
  updateSlot(slotId: string, slotData: UpdateSlotData): Promise<void>;
  getAdminSlotsList(): Promise<RawSlotData[]>;
  getScheduleSlotsList(startDate: string, endDate: string): Promise<RawScheduleSlotData[]>;
  getAdminSlotDetails(slotId: string): Promise<RawAdminSlotDetails | null>;
}

export const adminSlotDetailsQuery = () =>
  createAdminClient()
    .from('slots')
    .select(
      `
      id,
      location,
      start_time,
      end_time,
      max_capacity,
      price,
      cancellation_deadline_hours,
      status,
      workout_type_id,
      workout_type:workout_types(title),
      bookings(
        id,
        status,
        created_at,
        profiles(
          id,
          full_name,
          email
        )
      )
    `
    )
    .single();

export type RawAdminSlotDetails = QueryData<ReturnType<typeof adminSlotDetailsQuery>>;

export interface IWorkoutTypeRepository {
  getAllWorkoutTypes(): Promise<WorkoutType[]>;
}

// Slot Templates

export const allSlotTemplatesQuery = (client: SupabaseClient<Database> = createAdminClient()) =>
  client.from('slot_templates').select(
    `
      id,
      workout_type_id,
      location,
      day_of_week,
      start_time_local,
      duration_minutes,
      max_capacity,
      price,
      cancellation_deadline_hours,
      is_active,
      recurrence_start_date,
      recurrence_end_date,
      created_at,
      workout_type:workout_types(title)
    `
  );

export type RawSlotTemplateData = QueryData<ReturnType<typeof allSlotTemplatesQuery>>[number];

export interface CreateSlotTemplateData {
  workout_type_id: string;
  location: ClubLocationType;
  day_of_week: DayOfWeekType;
  start_time_local: string;
  duration_minutes: number;
  max_capacity: number;
  price: number;
  cancellation_deadline_hours: number;
  is_active: boolean;
  recurrence_start_date: string;
  recurrence_end_date: string | null;
}

export type UpdateSlotTemplateData = Partial<CreateSlotTemplateData>;

export interface ISlotTemplateRepository {
  getAllSlotTemplates(): Promise<RawSlotTemplateData[]>;
  getSlotTemplate(id: string): Promise<RawSlotTemplateData | null>;
  insertSlotTemplate(data: CreateSlotTemplateData): Promise<void>;
  updateSlotTemplate(id: string, data: UpdateSlotTemplateData): Promise<void>;
  toggleSlotTemplateActive(id: string): Promise<boolean>;
  deleteSlotTemplate(id: string): Promise<void>;
  /** The occurrences from the date on that already have a slot, whatever its status and wherever it was moved. */
  getSettledOccurrences(templateIds: string[], fromDate: string): Promise<OccurrenceKey[]>;
}
