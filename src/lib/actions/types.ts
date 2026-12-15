import type {User} from '@supabase/supabase-js';
import type {z} from 'zod';

import type {Profile} from '@/lib/supabase/types';

import type {DomainErrorCode} from '@/services/types';

/** Who may call an action that checks the session: only an admin, or anyone signed in (a client or an admin). */
export type SessionAccess = 'admin' | 'signedIn';

/** Who may call an action. `public` is everyone: there is no session check, so the work gets no caller. */
export type Access = SessionAccess | 'public';

/** The person calling an action, as the session check found them. */
export interface Caller {
  user: User;
  profile: Profile;
}

export interface Ok<Data> {
  success: true;
  data: Data;
}

export interface Fail<Code extends string> {
  success: false;
  error: Code;
}

/** What every action returns: its data, or a code the screen turns into text (ADR-0002). */
export type Result<Data, Code extends string> = Ok<Data> | Fail<Code | 'VALIDATION' | 'UNEXPECTED'>;

/**
 * The work of an action. It reports an expected refusal by returning `fail(code)` or by a service
 * throwing a domain error.
 */
type Work<Args extends unknown[], Data, Code extends string> = (...args: Args) => Promise<Ok<Data> | Fail<Code>>;

interface CommonDefinition<Schema extends z.ZodType, DeclaredDomainError extends DomainErrorCode> {
  input: Schema;
  /** The domain errors the work may throw; each becomes a failure with its code, any other is unexpected. */
  domainErrors?: readonly DeclaredDomainError[];
  /** The routes (from `ROUTES`) whose pages are stale once the work has answered. */
  invalidates: readonly string[];
}

interface PublicDefinition<
  Schema extends z.ZodType,
  Data,
  Code extends string,
  DeclaredDomainError extends DomainErrorCode
> extends CommonDefinition<Schema, DeclaredDomainError> {
  access: 'public';
  run: Work<[input: z.output<Schema>], Data, Code>;
}

interface SessionDefinition<
  Schema extends z.ZodType,
  Data,
  Code extends string,
  DeclaredDomainError extends DomainErrorCode
> extends CommonDefinition<Schema, DeclaredDomainError> {
  access: SessionAccess;
  run: Work<[input: z.output<Schema>, caller: Caller], Data, Code>;
}

export type ActionDefinition<
  Schema extends z.ZodType,
  Data,
  Code extends string,
  DeclaredDomainError extends DomainErrorCode
> =
  | PublicDefinition<Schema, Data, Code, DeclaredDomainError>
  | SessionDefinition<Schema, Data, Code, DeclaredDomainError>;
