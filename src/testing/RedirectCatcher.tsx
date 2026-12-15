import {isRedirectError} from 'next/dist/client/components/redirect-error';
import React from 'react';

interface RedirectCatcherProps {
  children: React.ReactNode;
}

interface RedirectCatcherState {
  caught: boolean;
}

/**
 * For component tests: stands in for the Next.js boundary that handles a redirect an action answered
 * with. Shows "redirected" once a redirect reaches it.
 */
export class RedirectCatcher extends React.Component<RedirectCatcherProps, RedirectCatcherState> {
  state = {caught: false};

  static getDerivedStateFromError(error: unknown) {
    if (!isRedirectError(error)) throw error;
    return {caught: true};
  }

  render() {
    return this.state.caught ? 'redirected' : this.props.children;
  }
}
