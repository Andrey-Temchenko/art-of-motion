import {revalidatePath} from 'next/cache';
import {unstable_rethrow} from 'next/navigation';

import type {z} from 'zod';

import {buildRevalidatePath} from '@/config/navigation';

import {USER_ROLE, USER_ROLE_VALUES} from '@/constants/roles';

import {requireRole} from '@/lib/supabase/session';
import type {Profile} from '@/lib/supabase/types';

import {DomainError, type DomainErrorCode} from '@/services/types';

import type {ActionDefinition, Fail, Ok, Result, SessionAccess} from './types';

export function ok(): Ok<undefined>;
export function ok<Data>(data: Data): Ok<Data>;
export function ok<Data>(data?: Data): Ok<Data | undefined> {
  return {success: true, data};
}

export function fail<Code extends string>(error: Code): Fail<Code> {
  return {success: false, error};
}

const ALLOWED_ROLES = {
  admin: [USER_ROLE.ADMIN],
  signedIn: USER_ROLE_VALUES
} as const satisfies Record<SessionAccess, readonly Profile['role'][]>;

/**
 * Declares a server action. In order: the session and role check (a missing session or a wrong role
 * redirects; a `public` action has no check), input validation, the work, the refresh of the stale
 * pages, the result.
 */
export function defineAction<
  Schema extends z.ZodType,
  Data,
  Code extends string = never,
  DeclaredDomainError extends DomainErrorCode = never
>(
  definition: ActionDefinition<Schema, Data, Code, DeclaredDomainError>
): (input: z.input<Schema>) => Promise<Result<Data, Code | DeclaredDomainError>> {
  const domainErrors: readonly DomainErrorCode[] = definition.domainErrors ?? [];
  const isDeclared = (code: DomainErrorCode): code is DeclaredDomainError => domainErrors.includes(code);

  return async input => {
    let work: (input: z.output<Schema>) => Promise<Ok<Data> | Fail<Code>>;
    if (definition.access === 'public') {
      work = definition.run;
    } else {
      try {
        const caller = await requireRole([...ALLOWED_ROLES[definition.access]]);
        work = validInput => definition.run(validInput, caller);
      } catch (error) {
        return unexpected('The session check failed:', error);
      }
    }

    const parsed = definition.input.safeParse(input);
    if (!parsed.success) return fail('VALIDATION');

    let result: Ok<Data> | Fail<Code | DeclaredDomainError>;
    try {
      result = await work(parsed.data);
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
