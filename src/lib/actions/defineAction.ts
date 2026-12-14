import {revalidatePath} from 'next/cache';
import {unstable_rethrow} from 'next/navigation';

import type {User} from '@supabase/supabase-js';
import type {z} from 'zod';

import {buildRevalidatePath} from '@/config/navigation';

import {USER_ROLE, USER_ROLE_VALUES} from '@/constants/roles';

import {requireRole} from '@/lib/supabase/session';
import type {Profile} from '@/lib/supabase/types';

import {DomainError, type DomainErrorCode} from '@/services/types';

/** Who may call an action: only an admin, or anyone signed in (a client or an admin). */
type Access = 'admin' | 'signedIn';

/** The person calling an action, as the session check found them. */
export interface Caller {
  user: User;
  profile: Profile;
}

export interface Ok<T> {
  success: true;
  data: T;
}

export interface Fail<E extends string> {
  success: false;
  error: E;
}

/** What every action returns: its data, or a code the screen turns into text (ADR-0002). */
export type Result<T, E extends string> = Ok<T> | Fail<E | 'VALIDATION' | 'UNEXPECTED'>;

export function ok(): Ok<undefined>;
export function ok<T>(data: T): Ok<T>;
export function ok<T>(data?: T): Ok<T | undefined> {
  return {success: true, data};
}

export function fail<E extends string>(error: E): Fail<E> {
  return {success: false, error};
}

interface ActionDefinition<Schema extends z.ZodType, T, E extends string, D extends DomainErrorCode> {
  access: Access;
  input: Schema;
  /** The work. It reports an expected refusal by returning `fail(code)` or by a service throwing a domain error. */
  run: (input: z.output<Schema>, caller: Caller) => Promise<Ok<T> | Fail<E>>;
  /** The domain errors the work may throw; each becomes a failure with its code, any other is unexpected. */
  domainErrors?: readonly D[];
  /** The routes (from `ROUTES`) whose pages are stale once the work has answered. */
  invalidates: readonly string[];
}

const ALLOWED_ROLES = {
  admin: [USER_ROLE.ADMIN],
  signedIn: USER_ROLE_VALUES
} as const satisfies Record<Access, readonly Profile['role'][]>;

/**
 * Declares a server action. In order: the session and role check (a missing session or a wrong role
 * redirects), input validation, the work, the refresh of the stale pages, the result.
 */
export function defineAction<Schema extends z.ZodType, T, E extends string, D extends DomainErrorCode = never>(
  definition: ActionDefinition<Schema, T, E, D>
): (input: z.input<Schema>) => Promise<Result<T, E | D>> {
  const domainErrors: readonly DomainErrorCode[] = definition.domainErrors ?? [];
  const isDeclared = (code: DomainErrorCode): code is D => domainErrors.includes(code);

  return async input => {
    let caller: Caller;
    try {
      caller = await requireRole([...ALLOWED_ROLES[definition.access]]);
    } catch (error) {
      return unexpected('The session check failed:', error);
    }

    const parsed = definition.input.safeParse(input);
    if (!parsed.success) return fail('VALIDATION');

    let result: Ok<T> | Fail<E | D>;
    try {
      result = await definition.run(parsed.data, caller);
    } catch (error) {
      if (!(error instanceof DomainError && isDeclared(error.code))) {
        return unexpected('An action failed:', error);
      }
      result = fail(error.code);
    }

    // Any answer of the work, a refusal included, is the current state, so the pages are stale.
    for (const route of definition.invalidates) {
      revalidatePath(buildRevalidatePath(route), 'page');
    }
    return result;
  };
}

/** Rethrows Next.js's own errors (a redirect); logs any other with its cause and hides its text. */
function unexpected(context: string, error: unknown): Fail<'UNEXPECTED'> {
  unstable_rethrow(error);
  console.error(context, error);
  return fail('UNEXPECTED');
}
