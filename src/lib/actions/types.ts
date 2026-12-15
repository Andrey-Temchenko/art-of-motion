import type {User} from '@supabase/supabase-js';
import type {z} from 'zod';

import type {Profile} from '@/lib/supabase/types';

import type {DomainErrorCode} from '@/services/types';

/** Who may call an action: only an admin, or anyone signed in (a client or an admin). */
export type Access = 'admin' | 'signedIn';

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

export interface ActionDefinition<
  Schema extends z.ZodType,
  Data,
  Code extends string,
  DeclaredDomainError extends DomainErrorCode
> {
  access: Access;
  input: Schema;
  /** The work. It reports an expected refusal by returning `fail(code)` or by a service throwing a domain error. */
  run: (input: z.output<Schema>, caller: Caller) => Promise<Ok<Data> | Fail<Code>>;
  /** The domain errors the work may throw; each becomes a failure with its code, any other is unexpected. */
  domainErrors?: readonly DeclaredDomainError[];
  /** The routes (from `ROUTES`) whose pages are stale once the work has answered. */
  invalidates: readonly string[];
}
