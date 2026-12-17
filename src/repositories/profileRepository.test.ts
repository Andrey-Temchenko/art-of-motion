import {beforeEach, describe, expect, it, vi} from 'vitest';

import {USER_ROLE} from '@/constants/roles';

import {createClient} from '@/lib/supabase/server';

import {getProfileRoleById} from './profileRepository';

vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));

const single = vi.fn();

describe('getProfileRoleById', () => {
  beforeEach(() => {
    single.mockReset();
    const supabase = {from: () => ({select: () => ({eq: () => ({single})})})};
    vi.mocked(createClient).mockResolvedValue(supabase as never);
  });

  it('returns the role', async () => {
    single.mockResolvedValue({data: {role: USER_ROLE.ADMIN}, error: null});

    await expect(getProfileRoleById('person-id')).resolves.toBe(USER_ROLE.ADMIN);
  });

  // Answering "client" here would send an admin who signs in during a failure to the client's area.
  it.each([
    ['the read fails', {code: '57014', message: 'canceling statement due to statement timeout'}],
    ['there is no profile', {code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object'}]
  ])('throws the database error when %s', async (_, error) => {
    single.mockResolvedValue({data: null, error});

    await expect(getProfileRoleById('person-id')).rejects.toBe(error);
  });
});
