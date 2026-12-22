---
paths:
  - 'src/**/*.tsx'
---

# React components

- Put `'use client'` on the small component that needs it, and keep the page and its layout on the server.
- Compute what follows from props and state during render, and reset state with a `key`. `useEffect` is for synchronizing with something outside React.
- Move an effect with a subscription, timer or listener into a hook with one clear job and a typed result.
- Add `useMemo` and `useCallback` only where the cost is measured or obvious.
- Describe mutually exclusive states with one discriminated union, not with several optional flags.
- Take `key` from an id. An index is fine only for a list that never changes.
- Load heavy client components (charts, video, editors) with `next/dynamic`.
- Use the native element (`<button>`, `<nav>`, `<label>`) before a `<div>` with a handler.
- Give every input a `<Label>`, visible or `sr-only`; a placeholder does not replace it.
- Write `alt` that says what the image shows, or `alt=""` for a decorative one.
