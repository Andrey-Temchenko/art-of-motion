import {type UserRoleType} from '@/constants/roles';

export interface AuthActionResponse {
  success?: boolean;
  error?: string;
  role?: UserRoleType;
}
