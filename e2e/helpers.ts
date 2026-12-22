import {randomUUID} from 'crypto';

import type {Page} from '@playwright/test';
import {expect} from '@playwright/test';

/** The first visit compiles the pages, so it and the first action there can take longer than the default wait. */
export const FIRST_VISIT = {timeout: 15000};

/** Fills in and sends the English registration page. */
export async function register(page: Page, email: string) {
  await page.getByLabel('Full Name').fill('New Client');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', {exact: true}).fill('TestPass123!');
  await page.getByRole('button', {name: 'Sign Up'}).click();
}

/**
 * Registers a client who exists only for this test, so a retry starts clean, and returns their email.
 * It ends on their schedule, in English.
 */
export async function registerNewClient(page: Page): Promise<string> {
  const email = `new-client-${randomUUID()}@test.com`;
  await page.goto('/en/register');
  await register(page, email);
  await expect(page).toHaveURL(/\/en\/dashboard\/schedule$/, FIRST_VISIT);
  return email;
}
