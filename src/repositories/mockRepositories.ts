import {vi} from 'vitest';
import type {Mocked} from 'vitest';

import type {
  IAdminRepository,
  IAuthRepository,
  IBookingRepository,
  IProfileRepository,
  ISlotRepository,
  ISlotTemplateRepository,
  IWorkoutTypeRepository
} from './types';

import type {RepositoryRegistry} from './index';

export type MockRepositoryRegistry = {[Name in keyof RepositoryRegistry]: Mocked<RepositoryRegistry[Name]>};

/**
 * Test double for the repository registry that services accept as their last argument.
 * Every method is a typed `vi.fn()` with no behaviour: each test sets the results it needs.
 */
export function createMockRepositories(): MockRepositoryRegistry {
  return {
    admin: {
      getAdminDashboardStats: vi.fn<IAdminRepository['getAdminDashboardStats']>(),
      getAdminClientsList: vi.fn<IAdminRepository['getAdminClientsList']>()
    },
    auth: {
      signInWithPassword: vi.fn<IAuthRepository['signInWithPassword']>(),
      signUp: vi.fn<IAuthRepository['signUp']>(),
      getGoogleSignInUrl: vi.fn<IAuthRepository['getGoogleSignInUrl']>(),
      exchangeCode: vi.fn<IAuthRepository['exchangeCode']>(),
      verifyResetToken: vi.fn<IAuthRepository['verifyResetToken']>(),
      sendPasswordResetEmail: vi.fn<IAuthRepository['sendPasswordResetEmail']>(),
      updatePassword: vi.fn<IAuthRepository['updatePassword']>(),
      signOut: vi.fn<IAuthRepository['signOut']>()
    },
    booking: {
      bookSlot: vi.fn<IBookingRepository['bookSlot']>(),
      cancelBooking: vi.fn<IBookingRepository['cancelBooking']>(),
      getClientBookingsList: vi.fn<IBookingRepository['getClientBookingsList']>()
    },
    profile: {
      getProfileById: vi.fn<IProfileRepository['getProfileById']>(),
      getProfileRoleById: vi.fn<IProfileRepository['getProfileRoleById']>()
    },
    slot: {
      findOverlappingSlots: vi.fn<ISlotRepository['findOverlappingSlots']>(),
      insertSlot: vi.fn<ISlotRepository['insertSlot']>(),
      updateSlotStatus: vi.fn<ISlotRepository['updateSlotStatus']>(),
      updateSlot: vi.fn<ISlotRepository['updateSlot']>(),
      getAdminSlotsList: vi.fn<ISlotRepository['getAdminSlotsList']>(),
      getScheduleSlotsList: vi.fn<ISlotRepository['getScheduleSlotsList']>(),
      getAdminSlotDetails: vi.fn<ISlotRepository['getAdminSlotDetails']>()
    },
    slotTemplate: {
      getAllSlotTemplates: vi.fn<ISlotTemplateRepository['getAllSlotTemplates']>(),
      getSlotTemplate: vi.fn<ISlotTemplateRepository['getSlotTemplate']>(),
      insertSlotTemplate: vi.fn<ISlotTemplateRepository['insertSlotTemplate']>(),
      updateSlotTemplate: vi.fn<ISlotTemplateRepository['updateSlotTemplate']>(),
      toggleSlotTemplateActive: vi.fn<ISlotTemplateRepository['toggleSlotTemplateActive']>(),
      deleteSlotTemplate: vi.fn<ISlotTemplateRepository['deleteSlotTemplate']>(),
      getSettledOccurrences: vi.fn<ISlotTemplateRepository['getSettledOccurrences']>()
    },
    workoutType: {
      getAllWorkoutTypes: vi.fn<IWorkoutTypeRepository['getAllWorkoutTypes']>()
    }
  };
}
