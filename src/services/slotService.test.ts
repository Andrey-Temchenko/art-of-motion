import {describe, it, expect, beforeEach} from 'vitest';

import {BOOKING_CANCELLED_BY} from '@/constants/bookingCancelledBy';
import type {BookingCancelledByType} from '@/constants/bookingCancelledBy';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import {createMockRepositories} from '@/repositories/mockRepositories';
import type {MockRepositoryRegistry} from '@/repositories/mockRepositories';
import type {RawAdminSlotDetails} from '@/repositories/types';

import {cancelAdminSlot, createSlot, getAdminSlots, getSlotDetails, updateAdminSlot} from './slotService';
import {DomainError} from './types';

const START_TIME = '2026-07-27T10:00:00.000Z';
const BEFORE_START = new Date('2026-07-27T09:59:59.999Z');

type RawAdminBooking = RawAdminSlotDetails['bookings'][number];

/** A cancelled booking is cancelled by the client, unless the test says by whom. */
function slotWithBookings(
  bookings: {id: string; status: RawAdminBooking['status']; cancelled_by?: BookingCancelledByType | null}[]
) {
  return {
    id: 'slot-1',
    location: CLUB_LOCATION.ALPHA,
    start_time: START_TIME,
    end_time: '2026-07-27T11:00:00.000Z',
    max_capacity: 10,
    price: 500,
    cancellation_deadline_hours: 24,
    status: SLOT_STATUS.SCHEDULED,
    workout_type_id: 'wt-1',
    workout_type: {title: 'mfr'},
    bookings: bookings.map(b => ({
      cancelled_by: b.status === BOOKING_STATUS.CANCELLED ? BOOKING_CANCELLED_BY.CLIENT : null,
      ...b,
      created_at: '2026-07-20T10:00:00.000Z',
      profiles: {id: `client-of-${b.id}`, full_name: 'Test User', email: 'user@test.com'}
    }))
  } satisfies RawAdminSlotDetails;
}

/** A failure as the repository throws it: the database's error with its code. */
function databaseError(code: string) {
  return Object.assign(new Error('database error'), {code});
}

describe('slotService', () => {
  let mockRepos: MockRepositoryRegistry;

  beforeEach(() => {
    mockRepos = createMockRepositories();
  });

  describe('createSlot', () => {
    const validData = {
      workout_type_id: 'wt-1',
      location: CLUB_LOCATION.ALPHA,
      kyiv_start: '2026-07-27T10:00',
      duration_minutes: 60,
      max_capacity: 10,
      price: 500,
      cancellation_deadline_hours: 24
    };

    it('should successfully create a slot if no overlaps', async () => {
      mockRepos.slot.findOverlappingSlots.mockResolvedValue([]);
      mockRepos.slot.insertSlot.mockResolvedValue();

      await expect(createSlot(validData, mockRepos)).resolves.toBeUndefined();
      expect(mockRepos.slot.findOverlappingSlots).toHaveBeenCalled();
      expect(mockRepos.slot.insertSlot).toHaveBeenCalled();
    });

    it('should throw DomainError(OVERLAP) if overlapping slots exist', async () => {
      mockRepos.slot.findOverlappingSlots.mockResolvedValue([{id: 'slot-1'}]);

      await expect(createSlot(validData, mockRepos)).rejects.toThrow(DomainError);
      await expect(createSlot(validData, mockRepos)).rejects.toMatchObject({code: 'OVERLAP'});
      expect(mockRepos.slot.insertSlot).not.toHaveBeenCalled();
    });

    it('refuses with OVERLAP when another slot takes the time between the check and the insert', async () => {
      mockRepos.slot.findOverlappingSlots.mockResolvedValue([]);
      mockRepos.slot.insertSlot.mockRejectedValue(databaseError('23P01'));

      await expect(createSlot(validData, mockRepos)).rejects.toMatchObject({name: 'DomainError', code: 'OVERLAP'});
    });

    it('lets the database error through unwrapped if overlap check fails', async () => {
      const error = new Error('Network error');
      mockRepos.slot.findOverlappingSlots.mockRejectedValue(error);

      await expect(createSlot(validData, mockRepos)).rejects.toBe(error);
      expect(mockRepos.slot.insertSlot).not.toHaveBeenCalled();
    });

    it('lets the database error through unwrapped if insert fails', async () => {
      const error = databaseError('23503');
      mockRepos.slot.findOverlappingSlots.mockResolvedValue([]);
      mockRepos.slot.insertSlot.mockRejectedValue(error);

      await expect(createSlot(validData, mockRepos)).rejects.toBe(error);
    });
  });

  describe('updateAdminSlot', () => {
    const updates = {
      kyiv_start: '2026-07-27T15:00',
      duration_minutes: 60,
      max_capacity: 2,
      cancellation_deadline_hours: 12
    };

    beforeEach(() => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(
        slotWithBookings([
          {id: 'b-1', status: BOOKING_STATUS.CONFIRMED},
          {id: 'b-2', status: BOOKING_STATUS.CONFIRMED},
          {id: 'b-3', status: BOOKING_STATUS.CANCELLED}
        ])
      );
      mockRepos.slot.findOverlappingSlots.mockResolvedValue([]);
      mockRepos.slot.updateSlot.mockResolvedValue();
    });

    it('saves only the given fields, when the capacity still holds the confirmed bookings', async () => {
      await updateAdminSlot('slot-1', updates, BEFORE_START, mockRepos);

      expect(mockRepos.slot.updateSlot).toHaveBeenCalledExactlyOnceWith('slot-1', {
        start_time: '2026-07-27T12:00:00.000Z',
        end_time: '2026-07-27T13:00:00.000Z',
        max_capacity: 2,
        cancellation_deadline_hours: 12
      });
    });

    it('refuses with NOT_FOUND when the slot no longer exists', async () => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(null);

      await expect(updateAdminSlot('slot-1', updates, BEFORE_START, mockRepos)).rejects.toMatchObject({
        code: 'NOT_FOUND'
      });
      expect(mockRepos.slot.updateSlot).not.toHaveBeenCalled();
    });

    it('refuses a new start with STARTED from the moment the slot starts', async () => {
      await expect(updateAdminSlot('slot-1', updates, new Date(START_TIME), mockRepos)).rejects.toMatchObject({
        name: 'DomainError',
        code: 'STARTED'
      });
      expect(mockRepos.slot.updateSlot).not.toHaveBeenCalled();
    });

    it('saves the other fields of a slot that has started, when its start is the one the form showed', async () => {
      // 10:00 UTC is 13:00 in Kyiv in summer.
      const correction = {...updates, kyiv_start: '2026-07-27T13:00', duration_minutes: 45};

      await updateAdminSlot('slot-1', correction, new Date(START_TIME), mockRepos);

      expect(mockRepos.slot.updateSlot).toHaveBeenCalledExactlyOnceWith('slot-1', {
        start_time: START_TIME,
        end_time: '2026-07-27T10:45:00.000Z',
        max_capacity: 2,
        cancellation_deadline_hours: 12
      });
    });

    it.each([
      {when: 'before its start', now: BEFORE_START},
      {when: 'after its start', now: new Date(START_TIME)}
    ])('refuses any edit of a cancelled slot with SLOT_CANCELLED $when', async ({now}) => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue({...slotWithBookings([]), status: SLOT_STATUS.CANCELLED});

      await expect(updateAdminSlot('slot-1', updates, now, mockRepos)).rejects.toMatchObject({
        name: 'DomainError',
        code: 'SLOT_CANCELLED'
      });
      expect(mockRepos.slot.updateSlot).not.toHaveBeenCalled();
    });

    it('refuses with CAPACITY_BELOW_BOOKINGS when the capacity is below the confirmed bookings', async () => {
      await expect(
        updateAdminSlot('slot-1', {...updates, max_capacity: 1}, BEFORE_START, mockRepos)
      ).rejects.toMatchObject({
        code: 'CAPACITY_BELOW_BOOKINGS'
      });
      expect(mockRepos.slot.updateSlot).not.toHaveBeenCalled();
    });

    it('refuses with OVERLAP when another slot takes the new time', async () => {
      mockRepos.slot.findOverlappingSlots.mockResolvedValue([{id: 'slot-2'}]);

      await expect(updateAdminSlot('slot-1', updates, BEFORE_START, mockRepos)).rejects.toMatchObject({
        code: 'OVERLAP'
      });
      expect(mockRepos.slot.updateSlot).not.toHaveBeenCalled();
    });

    it.each([
      {databaseCode: 'P0004', change: 'a booking', code: 'CAPACITY_BELOW_BOOKINGS'},
      {databaseCode: '23P01', change: 'another slot', code: 'OVERLAP'}
    ])('refuses with $code when $change gets in between the check and the update', async ({databaseCode, code}) => {
      mockRepos.slot.updateSlot.mockRejectedValue(databaseError(databaseCode));

      await expect(updateAdminSlot('slot-1', updates, BEFORE_START, mockRepos)).rejects.toMatchObject({
        name: 'DomainError',
        code
      });
    });

    it.each(['getAdminSlotDetails', 'findOverlappingSlots', 'updateSlot'] as const)(
      'lets the database error through unwrapped if %s fails',
      async method => {
        const error = new Error('connection reset');
        mockRepos.slot[method].mockRejectedValue(error);

        await expect(updateAdminSlot('slot-1', updates, BEFORE_START, mockRepos)).rejects.toBe(error);
      }
    );
  });

  describe('cancelAdminSlot', () => {
    it('marks the slot cancelled', async () => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(slotWithBookings([]));
      mockRepos.slot.updateSlotStatus.mockResolvedValue();

      await cancelAdminSlot('slot-1', mockRepos);

      expect(mockRepos.slot.updateSlotStatus).toHaveBeenCalledExactlyOnceWith('slot-1', SLOT_STATUS.CANCELLED);
    });

    it('refuses with NOT_FOUND when the slot no longer exists', async () => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(null);

      await expect(cancelAdminSlot('slot-1', mockRepos)).rejects.toMatchObject({code: 'NOT_FOUND'});
      expect(mockRepos.slot.updateSlotStatus).not.toHaveBeenCalled();
    });

    it('refuses with STARTED when the database says the slot has started', async () => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(slotWithBookings([]));
      mockRepos.slot.updateSlotStatus.mockRejectedValue(databaseError('P0007'));

      await expect(cancelAdminSlot('slot-1', mockRepos)).rejects.toMatchObject({name: 'DomainError', code: 'STARTED'});
    });

    it('lets the database error through unwrapped if the update fails', async () => {
      const error = new Error('connection reset');
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(slotWithBookings([]));
      mockRepos.slot.updateSlotStatus.mockRejectedValue(error);

      await expect(cancelAdminSlot('slot-1', mockRepos)).rejects.toBe(error);
    });
  });

  describe('getAdminSlots', () => {
    it('should return mapped slots list from repo', async () => {
      const mockRawSlots = [
        {
          id: 'slot-1',
          location: CLUB_LOCATION.ALPHA,
          start_time: '2026-07-27T10:00:00Z',
          end_time: '2026-07-27T11:00:00Z',
          max_capacity: 5,
          price: 100,
          status: SLOT_STATUS.SCHEDULED,
          workout_type: {title: 'Boxing'},
          bookings: [{id: 'b-1', status: BOOKING_STATUS.CONFIRMED}]
        }
      ];
      mockRepos.slot.getAdminSlotsList.mockResolvedValue(mockRawSlots);

      const result = await getAdminSlots(new Date('2026-07-27T09:00:00Z'), mockRepos);
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: 'slot-1',
        location: CLUB_LOCATION.ALPHA,
        start_time: '2026-07-27T10:00:00Z',
        end_time: '2026-07-27T11:00:00Z',
        max_capacity: 5,
        price: 100,
        state: {kind: 'bookable'},
        workout_title_key: 'Boxing',
        bookings_count: 1
      });
    });

    it('should throw generic Error if repo fails', async () => {
      mockRepos.slot.getAdminSlotsList.mockRejectedValue(new Error('DB connection lost'));

      await expect(getAdminSlots(new Date('2026-07-27T09:00:00Z'), mockRepos)).rejects.toThrow('Failed to load slots');
    });
  });

  describe('getSlotDetails', () => {
    it('offers the admin to cancel only confirmed bookings, while the slot has not started', async () => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(
        slotWithBookings([
          {id: 'confirmed', status: BOOKING_STATUS.CONFIRMED},
          {id: 'cancelled', status: BOOKING_STATUS.CANCELLED}
        ])
      );

      const details = await getSlotDetails('slot-1', new Date('2026-07-27T09:59:59.999Z'), mockRepos);

      expect(details?.bookings.map(b => [b.id, b.isCancellable])).toEqual([
        ['confirmed', true],
        ['cancelled', false]
      ]);
    });

    it('offers no cancellation from the moment the slot starts', async () => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(
        slotWithBookings([{id: 'confirmed', status: BOOKING_STATUS.CONFIRMED}])
      );

      const details = await getSlotDetails('slot-1', new Date(START_TIME), mockRepos);

      expect(details?.bookings[0].isCancellable).toBe(false);
    });

    const CANCELLED_BY_EACH = [
      {id: 'by-client', status: BOOKING_STATUS.CANCELLED, cancelled_by: BOOKING_CANCELLED_BY.CLIENT},
      {id: 'by-admin', status: BOOKING_STATUS.CANCELLED, cancelled_by: BOOKING_CANCELLED_BY.ADMIN},
      {id: 'by-slot', status: BOOKING_STATUS.CANCELLED, cancelled_by: BOOKING_CANCELLED_BY.SLOT}
    ];

    it('lists as lost places only the bookings cancelled together with the slot', async () => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue({
        ...slotWithBookings(CANCELLED_BY_EACH),
        status: SLOT_STATUS.CANCELLED
      });

      const details = await getSlotDetails('slot-1', BEFORE_START, mockRepos);

      expect(details?.lost_places.map(b => b.id)).toEqual(['by-slot']);
    });

    it('lists no lost places while the slot is not cancelled', async () => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(slotWithBookings(CANCELLED_BY_EACH));

      const details = await getSlotDetails('slot-1', BEFORE_START, mockRepos);

      expect(details?.lost_places).toEqual([]);
    });

    it('says whether each booking is confirmed or who cancelled it', async () => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(
        slotWithBookings([{id: 'confirmed', status: BOOKING_STATUS.CONFIRMED}, ...CANCELLED_BY_EACH])
      );

      const details = await getSlotDetails('slot-1', BEFORE_START, mockRepos);

      expect(details?.bookings.map(b => [b.id, b.state])).toEqual([
        ['confirmed', {kind: 'confirmed'}],
        ['by-client', {kind: 'cancelled', by: 'client'}],
        ['by-admin', {kind: 'cancelled', by: 'admin'}],
        ['by-slot', {kind: 'cancelled', by: 'slot'}]
      ]);
    });

    it.each([
      {what: 'cancelled by nobody', status: BOOKING_STATUS.CANCELLED, cancelled_by: null},
      {what: 'confirmed but cancelled by someone', status: BOOKING_STATUS.CONFIRMED, cancelled_by: 'client' as const}
    ])('fails on a booking $what, which the database forbids', async ({status, cancelled_by}) => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(slotWithBookings([{id: 'b-1', status, cancelled_by}]));

      await expect(getSlotDetails('slot-1', BEFORE_START, mockRepos)).rejects.toThrow('Failed to load slot details');
    });
  });
});
