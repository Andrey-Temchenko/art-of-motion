/**
 * The codes of a failed Google sign-in or reset link that travel in the address of a page, because a link cannot return a result
 * (ADR-0002). Anyone can write an address, so a page shows a text only for the code it knows.
 */
export const AUTH_FAILURE = {
  GOOGLE_SIGN_IN_FAILED: 'GOOGLE_SIGN_IN_FAILED',
  RESET_LINK_INVALID: 'RESET_LINK_INVALID'
} as const;

export type AuthFailureType = (typeof AUTH_FAILURE)[keyof typeof AUTH_FAILURE];

/** The query parameter that carries the code. */
export const AUTH_FAILURE_PARAM = 'error';
