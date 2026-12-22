import React from 'react';

interface AuthFormSkeletonProps {
  /** How many fields the form has. */
  fields: number;
  /** Whether signing in with Google and a link to the other page follow the form. */
  hasGoogleSignIn?: boolean;
}

/** Holds the place of an auth form until the browser reads the address. It is about as high as the form, so the card does not jump. */
export function AuthFormSkeleton({fields, hasGoogleSignIn = false}: AuthFormSkeletonProps) {
  return (
    <div aria-hidden="true" data-testid="auth-form-skeleton" className="animate-pulse">
      <div className="mb-4 space-y-4">
        {Array.from({length: fields}, (_, index) => (
          <div key={index} className="space-y-2">
            <div className="bg-muted h-3.5 w-24 rounded-md" />
            <div className="bg-muted h-12 rounded-xl" />
          </div>
        ))}
        <div className="pt-2">
          <div className="bg-muted h-14 rounded-full" />
        </div>
      </div>
      {hasGoogleSignIn && (
        <>
          <div className="mt-2 mb-6 h-4" />
          <div className="bg-muted h-14 rounded-full" />
          <div className="mt-8 pb-4">
            <div className="bg-muted mx-auto h-5 w-48 rounded-md" />
          </div>
        </>
      )}
    </div>
  );
}
