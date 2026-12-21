import React from 'react';

import {screen} from '@testing-library/react';
import {describe, it, expect, vi} from 'vitest';

import type {Locale} from '@/lib/i18n/config';

import {Layout} from './Layout';

import {renderWithDictionary} from '@/testing/renderWithDictionary';

// Mock dependencies
vi.mock('next/navigation', () => ({
  useRouter: () => ({push: vi.fn()}),
  usePathname: () => '/en/dashboard'
}));

vi.mock('@/actions/auth', () => ({
  signOutAction: vi.fn()
}));

describe('Layout component', () => {
  it('renders children correctly', () => {
    renderWithDictionary(
      <Layout navItems={[]} locale={'en' as Locale}>
        <div data-testid="child-content">Test Child Content</div>
      </Layout>
    );

    expect(screen.getByTestId('child-content')).toBeInTheDocument();
  });

  it('renders sidebar navigation items', () => {
    const navItems = [
      {label: 'Dashboard', href: '/dashboard'},
      {label: 'Settings', href: '/settings'}
    ];

    renderWithDictionary(
      <Layout navItems={navItems} locale={'en' as Locale}>
        <div>Content</div>
      </Layout>
    );

    // Desktop sidebar has these links
    const dashboardLinks = screen.getAllByText('Dashboard');
    expect(dashboardLinks.length).toBeGreaterThan(0);

    const settingsLinks = screen.getAllByText('Settings');
    expect(settingsLinks.length).toBeGreaterThan(0);
  });
});
