import {beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {USER_ROLE} from '@/constants/roles';

import {getRepositories} from '@/repositories';

import {signIn, signUp} from '@/services/authService';

import {
  actAs,
  admin,
  client,
  createPerson,
  deletePersonByEmail,
  newConnection,
  SEED_ADMIN,
  SEED_CLIENT,
  serviceRole,
  signInSeededPeople
} from './helpers';

vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));

// Postgres raise_exception: a trigger refused the change.
const REFUSED_BY_TRIGGER = 'P0001';
// Postgres insufficient_privilege: no policy allows the write.
const PERMISSION_DENIED = '42501';
// PostgREST: the query asked for one row and found none.
const NO_SUCH_ROW = 'PGRST116';

// Only this file uses this person. A test that changes a profile changes theirs, so that a hole in
// a rule does not turn the seeded client into an admin for the other test files.
const NEWCOMER = {name: 'Profile Newcomer', email: 'profiles-newcomer@test.com', password: 'TestPass123!'};

const {getProfileById} = getRepositories().profile;

/** The profile as the database holds it. */
async function storedProfile(column: 'id' | 'email', value: string) {
  const {data, error} = await serviceRole.from('profiles').select('*').eq(column, value).single();
  if (error) throw error;
  return data;
}

beforeAll(signInSeededPeople);

// Before a test, for a run that crashed; after it, also when the test failed.
beforeEach(async () => {
  await deletePersonByEmail(NEWCOMER.email);
  return () => deletePersonByEmail(NEWCOMER.email);
});

describe('who reads a profile', () => {
  it('lets a client read their own', async () => {
    actAs(client);

    await expect(getProfileById(SEED_CLIENT.id)).resolves.toMatchObject({
      id: SEED_CLIENT.id,
      email: SEED_CLIENT.email,
      role: USER_ROLE.CLIENT
    });
  });

  it("does not let a client read someone else's", async () => {
    actAs(client);

    await expect(getProfileById(SEED_ADMIN.id)).rejects.toMatchObject({code: NO_SUCH_ROW});
  });

  it('shows a client who asks for every profile only their own', async () => {
    const {data, error} = await client.from('profiles').select('id');

    expect(error).toBeNull();
    expect(data).toEqual([{id: SEED_CLIENT.id}]);
  });

  it('lets an admin read any', async () => {
    const {id} = await createPerson(NEWCOMER);
    actAs(admin);

    await expect(getProfileById(id)).resolves.toMatchObject({id, email: NEWCOMER.email, full_name: NEWCOMER.name});
    await expect(getProfileById(SEED_CLIENT.id)).resolves.toMatchObject({id: SEED_CLIENT.id});
  });
});

// The app has no service for these attempts: the person writes through their own session.
describe('a client writing profiles directly', () => {
  it.each([
    {what: 'role', change: {role: USER_ROLE.ADMIN}},
    {what: 'email', change: {email: 'profiles-someone-else@test.com'}}
  ])('is refused a change of their own $what, and the row stays as it was', async ({change}) => {
    const {id, connection} = await createPerson(NEWCOMER);
    const before = await storedProfile('id', id);

    const {error} = await connection.from('profiles').update(change).eq('id', id);

    expect(error?.code).toBe(REFUSED_BY_TRIGGER);
    expect(await storedProfile('id', id)).toEqual(before);
  });

  // The rule about the role guards a change of a profile, so a new profile must be refused as well.
  it('is refused a new profile with the admin role in place of their own, and the row stays as it was', async () => {
    const {id, connection} = await createPerson(NEWCOMER);
    const before = await storedProfile('id', id);

    await connection.from('profiles').delete().eq('id', id);
    const {error} = await connection
      .from('profiles')
      .insert({id, email: NEWCOMER.email, full_name: NEWCOMER.name, role: USER_ROLE.ADMIN});

    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await storedProfile('id', id)).toEqual(before);
  });

  it.each([
    {what: 'name and phone', change: {full_name: 'Changed by a stranger', phone: '+380000000000'}},
    {what: 'role', change: {role: USER_ROLE.ADMIN}},
    {what: 'email', change: {email: 'profiles-someone-else@test.com'}}
  ])("does not change someone else's $what, and the row stays as it was", async ({change}) => {
    const {id} = await createPerson(NEWCOMER);
    const before = await storedProfile('id', id);

    // The policy hides the row, so the update finds nothing to change and reports no error.
    const {error} = await client.from('profiles').update(change).eq('id', id);

    expect(error).toBeNull();
    expect(await storedProfile('id', id)).toEqual(before);
  });
});

describe('a registration', () => {
  const clientProfile = {full_name: NEWCOMER.name, email: NEWCOMER.email, role: USER_ROLE.CLIENT};

  it("creates a client's profile with the person's name and email", async () => {
    actAs(newConnection());

    const role = await signUp({fullName: NEWCOMER.name, email: NEWCOMER.email, password: NEWCOMER.password});

    expect(role).toBe(USER_ROLE.CLIENT);
    expect(await storedProfile('email', NEWCOMER.email)).toMatchObject(clientProfile);
  });

  // The app never sends a role, but anyone can send their own request with the public key.
  it('creates a client also when the request asks for the admin role', async () => {
    const {error} = await newConnection().auth.signUp({
      email: NEWCOMER.email,
      password: NEWCOMER.password,
      options: {data: {full_name: NEWCOMER.name, role: USER_ROLE.ADMIN}}
    });

    expect(error).toBeNull();
    expect(await storedProfile('email', NEWCOMER.email)).toMatchObject(clientProfile);
  });
});

describe('the role of a person who signs in', () => {
  it.each([
    {person: SEED_CLIENT, role: USER_ROLE.CLIENT},
    {person: SEED_ADMIN, role: USER_ROLE.ADMIN}
  ])('is the one in their profile: $role', async ({person, role}) => {
    actAs(newConnection());

    await expect(signIn({email: person.email, password: person.password})).resolves.toBe(role);
  });

  // Answering "client" here would send an admin whose profile is gone to the client's area.
  it('fails to be read when they have no profile', async () => {
    const {id} = await createPerson(NEWCOMER);
    const {error} = await serviceRole.from('profiles').delete().eq('id', id);
    if (error) throw error;
    actAs(newConnection());

    await expect(signIn({email: NEWCOMER.email, password: NEWCOMER.password})).rejects.toMatchObject({
      code: NO_SUCH_ROW
    });
  });
});
