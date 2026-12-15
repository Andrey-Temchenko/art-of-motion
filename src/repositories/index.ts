import * as adminRepository from './adminRepository';
import * as authRepository from './authRepository';
import * as bookingRepository from './bookingRepository';
import * as profileRepository from './profileRepository';
import * as slotRepository from './slotRepository';
import * as slotTemplateRepository from './slotTemplateRepository';
import type {
  IAdminRepository,
  IAuthRepository,
  IBookingRepository,
  IProfileRepository,
  ISlotRepository,
  ISlotTemplateRepository,
  IWorkoutTypeRepository
} from './types';
import * as workoutTypeRepository from './workoutTypeRepository';

export interface RepositoryRegistry {
  admin: IAdminRepository;
  auth: IAuthRepository;
  booking: IBookingRepository;
  profile: IProfileRepository;
  slot: ISlotRepository;
  slotTemplate: ISlotTemplateRepository;
  workoutType: IWorkoutTypeRepository;
}

const supabaseRegistry: RepositoryRegistry = {
  admin: adminRepository,
  auth: authRepository,
  booking: bookingRepository,
  profile: profileRepository,
  slot: slotRepository,
  slotTemplate: slotTemplateRepository,
  workoutType: workoutTypeRepository
};

export function getRepositories(): RepositoryRegistry {
  return supabaseRegistry;
}
