import {beforeAll, describe, expect, it} from 'vitest';

import {admin, client, type Connection, serviceRole, signInSeededPeople, visitor} from './helpers';

async function isAdmin(supabase: Connection) {
  const {data, error} = await supabase.rpc('is_admin');
  if (error) throw error;
  return data;
}

beforeAll(signInSeededPeople);

describe('who the database treats as an admin', () => {
  it('does not treat an anonymous visitor as an admin', async () => {
    expect(await isAdmin(visitor)).toBe(false);
  });

  it('does not treat a signed-in client as an admin', async () => {
    expect(await isAdmin(client)).toBe(false);
  });

  it('treats a user with the admin role as an admin', async () => {
    expect(await isAdmin(admin)).toBe(true);
  });

  it('treats the service role as an admin', async () => {
    expect(await isAdmin(serviceRole)).toBe(true);
  });
});

describe('trusted database sessions', () => {
  it('lets the auth server copy a changed email into the profile', async () => {
    const stamp = Date.now();
    const {data: created, error: createError} = await serviceRole.auth.admin.createUser({
      email: `is-admin-${stamp}@test.com`,
      password: 'TestPass123!',
      email_confirm: true
    });
    if (createError) throw createError;
    const userId = created.user.id;

    try {
      const newEmail = `is-admin-${stamp}-renamed@test.com`;
      const {error: updateError} = await serviceRole.auth.admin.updateUserById(userId, {
        email: newEmail,
        email_confirm: true
      });

      expect(updateError).toBeNull();
      const {data: profile} = await serviceRole.from('profiles').select('email').eq('id', userId).single();
      expect(profile?.email).toBe(newEmail);
    } finally {
      const {error: deleteError} = await serviceRole.auth.admin.deleteUser(userId);
      if (deleteError) throw deleteError;
    }
  });
});

describe('what an anonymous visitor can read', () => {
  it('sees no bookings and no profiles', async () => {
    const bookings = await visitor.from('bookings').select('id');
    const profiles = await visitor.from('profiles').select('id');

    expect(bookings.data).toEqual([]);
    expect(profiles.data).toEqual([]);
  });
});
