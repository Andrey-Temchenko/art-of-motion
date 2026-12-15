import {revalidatePath} from 'next/cache';
import {isRedirectError} from 'next/dist/client/components/redirect-error';
import {redirect} from 'next/navigation';

import type {User} from '@supabase/supabase-js';
import {beforeEach, describe, expect, expectTypeOf, it, vi} from 'vitest';
import {z} from 'zod';

import {USER_ROLE, type UserRoleType} from '@/constants/roles';

import {requireRole} from '@/lib/supabase/session';
import type {Profile} from '@/lib/supabase/types';

import {DomainError} from '@/services/types';

import {defineAction, fail, ok} from './defineAction';
import type {ActionDefinition, Caller, SessionAccess} from './types';

vi.mock('next/cache', () => ({revalidatePath: vi.fn()}));
vi.mock('@/lib/supabase/session', () => ({requireRole: vi.fn()}));

/** Who is signed in for the next call: a person with a role, or nobody. */
function signIn(role: UserRoleType | null) {
  vi.mocked(requireRole).mockImplementation(async allowedRoles => {
    if (!role) redirect('/login');
    if (!allowedRoles.includes(role)) redirect('/dashboard');
    const user = {id: `${role}-id`} as User;
    const profile = {id: user.id, role} as Profile;
    return {user, profile};
  });
}

const run = vi.fn();

const adminAction = defineAction({
  access: 'admin',
  input: z.object({name: z.string().min(1)}),
  run,
  domainErrors: ['OVERLAP'],
  invalidates: ['/admin/slots']
});

describe('defineAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    run.mockResolvedValue(ok());
  });

  it('lets the redirect to sign in through when nobody is signed in, and does no work', async () => {
    signIn(null);

    await expect(adminAction({name: 'Yoga'})).rejects.toSatisfy(isRedirectError);
    expect(run).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('lets the redirect to the dashboard through when a client calls an admin action, and does no work', async () => {
    signIn(USER_ROLE.CLIENT);

    await expect(adminAction({name: 'Yoga'})).rejects.toSatisfy(isRedirectError);
    expect(run).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('answers VALIDATION to input the schema rejects, without field errors, and does no work', async () => {
    signIn(USER_ROLE.ADMIN);

    await expect(adminAction({name: ''})).resolves.toEqual({success: false, error: 'VALIDATION'});
    expect(run).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('returns the data of the work and refreshes the declared pages', async () => {
    signIn(USER_ROLE.ADMIN);
    run.mockResolvedValue(ok({id: 'slot-1'}));

    await expect(adminAction({name: 'Yoga'})).resolves.toEqual({success: true, data: {id: 'slot-1'}});
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/[locale]/admin/slots', 'page');
  });

  it('returns a refusal of the work as its code, and still refreshes the declared pages', async () => {
    signIn(USER_ROLE.ADMIN);
    run.mockResolvedValue(fail('SLOT_FULL'));

    await expect(adminAction({name: 'Yoga'})).resolves.toEqual({success: false, error: 'SLOT_FULL'});
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/[locale]/admin/slots', 'page');
  });

  it('returns a domain error the work throws as its code, and still refreshes the declared pages', async () => {
    signIn(USER_ROLE.ADMIN);
    run.mockRejectedValue(new DomainError('OVERLAP', 'Another slot takes this time'));

    await expect(adminAction({name: 'Yoga'})).resolves.toEqual({success: false, error: 'OVERLAP'});
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/[locale]/admin/slots', 'page');
  });

  it.each([
    {failure: 'a raw error', error: new Error('connection to 10.0.0.5 refused')},
    {failure: 'a domain error the action does not declare', error: new DomainError('NOT_FOUND', 'Slot 42 not found')}
  ])('logs $failure from the work, answers UNEXPECTED without its text, and refreshes nothing', async ({error}) => {
    signIn(USER_ROLE.ADMIN);
    run.mockRejectedValue(error);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await adminAction({name: 'Yoga'});

    expect(result).toEqual({success: false, error: 'UNEXPECTED'});
    expect(JSON.stringify(result)).not.toContain(error.message);
    expect(log).toHaveBeenCalledWith(expect.any(String), error);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('logs a failure of the session check and answers UNEXPECTED, and does no work', async () => {
    const error = new Error('profiles: connection reset');
    vi.mocked(requireRole).mockRejectedValue(error);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(adminAction({name: 'Yoga'})).resolves.toEqual({success: false, error: 'UNEXPECTED'});
    expect(log).toHaveBeenCalledWith(expect.any(String), error);
    expect(run).not.toHaveBeenCalled();
  });

  it('lets a redirect from the work through, and refreshes nothing', async () => {
    signIn(USER_ROLE.ADMIN);
    run.mockImplementation(async () => redirect('/admin/slots'));

    await expect(adminAction({name: 'Yoga'})).rejects.toSatisfy(isRedirectError);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([USER_ROLE.CLIENT, USER_ROLE.ADMIN])(
    'runs a signed-in action for a %s, with the validated input and the caller',
    async role => {
      signIn(role);
      const signedInAction = defineAction({
        access: 'signedIn',
        input: z.object({name: z.string().trim()}),
        run,
        invalidates: []
      });

      await expect(signedInAction({name: '  Yoga '})).resolves.toEqual({success: true, data: undefined});
      expect(run).toHaveBeenCalledWith({name: 'Yoga'}, {user: {id: `${role}-id`}, profile: {id: `${role}-id`, role}});
    }
  );

  describe('with public access', () => {
    const publicAction = defineAction({
      access: 'public',
      input: z.object({name: z.string().trim().min(1)}),
      run,
      invalidates: []
    });

    it('does the work without asking for a session, with the validated input and no caller', async () => {
      signIn(null);
      run.mockResolvedValue(ok('done'));

      await expect(publicAction({name: '  Yoga '})).resolves.toEqual({success: true, data: 'done'});
      expect(requireRole).not.toHaveBeenCalled();
      expect(run).toHaveBeenCalledExactlyOnceWith({name: 'Yoga'});
    });

    it('answers VALIDATION to input the schema rejects, and does no work', async () => {
      await expect(publicAction({name: ' '})).resolves.toEqual({success: false, error: 'VALIDATION'});
      expect(run).not.toHaveBeenCalled();
    });

    it('lets a redirect from the work through', async () => {
      run.mockImplementation(async () => redirect('https://accounts.google.com'));

      await expect(publicAction({name: 'Yoga'})).rejects.toSatisfy(isRedirectError);
    });

    it('has no caller in the type of its work, unlike the levels that check the session', () => {
      type Definition = ActionDefinition<z.ZodString, void, never, never>;
      type PublicWork = Extract<Definition, {access: 'public'}>['run'];
      type SessionWork = Extract<Definition, {access: SessionAccess}>['run'];

      expectTypeOf<Parameters<PublicWork>>().toEqualTypeOf<[input: string]>();
      expectTypeOf<Parameters<SessionWork>>().toEqualTypeOf<[input: string, caller: Caller]>();
    });
  });
});
