import {randomUUID} from 'crypto';

import {expect, test, type Page} from '@playwright/test';

// Every test starts signed out and signs in by itself.
test.use({storageState: {cookies: [], origins: []}, locale: 'en-US'});

const EMAIL = process.env.TEST_USER_EMAIL || 'user@test.com';
const PASSWORD = process.env.TEST_USER_PASSWORD || 'TestPass123!';

// The first visit compiles the pages, which takes longer than the default wait.
const FIRST_VISIT = {timeout: 15000};

async function signIn(page: Page, password: string) {
  await page.getByTestId('login-email-input').fill(EMAIL);
  await page.getByTestId('login-password-input').fill(password);
  await page.getByTestId('login-submit-btn').click();
}

async function register(page: Page, email: string) {
  await page.getByLabel('Full Name').fill('New Client');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', {exact: true}).fill('TestPass123!');
  await page.getByRole('button', {name: 'Sign Up'}).click();
}

test.describe('Sign in with an email', () => {
  test('says that the email or password is wrong, in the language of the page', async ({page}) => {
    await page.goto('/ru/login');

    await signIn(page, 'not-the-password');

    await expect(page.getByText('Неверный email или пароль')).toBeVisible(FIRST_VISIT);
    await expect(page).toHaveURL(/\/ru\/login$/);
  });

  test('leads to the schedule when the address in the link is foreign', async ({page, baseURL}) => {
    await page.goto(`/en/login?redirect=${encodeURIComponent('https://example.com/en/dashboard')}`);

    await signIn(page, PASSWORD);

    await expect(page).toHaveURL(`${baseURL}/en/dashboard/schedule`, FIRST_VISIT);
  });

  test('returns to the requested page, also after a look at registration', async ({page, baseURL}) => {
    await page.goto('/en/dashboard/my-bookings');
    await expect(page).toHaveURL(/\/en\/login\?redirect=/, FIRST_VISIT);
    await page.getByRole('link', {name: 'Sign Up'}).click();
    await expect(page).toHaveURL(/\/en\/register\?redirect=/, FIRST_VISIT);
    await page.getByRole('link', {name: 'Sign In'}).click();
    await expect(page).toHaveURL(/\/en\/login\?redirect=/);

    await signIn(page, PASSWORD);

    await expect(page).toHaveURL(`${baseURL}/en/dashboard/my-bookings`, FIRST_VISIT);
  });
});

test.describe('Registration with an email', () => {
  test('says that the email already has an account', async ({page}) => {
    await page.goto('/en/register');

    await register(page, EMAIL);

    await expect(page.getByText('An account with this email already exists. Sign in instead')).toBeVisible(FIRST_VISIT);
    await expect(page).toHaveURL(/\/en\/register$/);
  });

  test('signs the new client in and leads to the schedule', async ({page, baseURL}) => {
    await page.goto('/en/register');

    // A new email each run, so that a retry does not meet the account of the run before.
    await register(page, `new-client-${randomUUID()}@test.com`);

    await expect(page).toHaveURL(`${baseURL}/en/dashboard/schedule`, FIRST_VISIT);
    await expect(page.getByTestId('user-menu-trigger')).toBeVisible();
  });
});
