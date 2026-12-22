import {expect, test, type APIRequestContext} from '@playwright/test';

import {FIRST_VISIT, registerNewClient} from './helpers';

// Every test starts signed out.
test.use({storageState: {cookies: [], origins: []}, locale: 'en-US'});

/** Where the local Supabase stack keeps the emails it sends (Mailpit). */
const MAILBOX_URL = process.env.MAILPIT_URL || 'http://127.0.0.1:54324';
const NEW_PASSWORD = 'BrandNewPass456!';

/** The link in the newest email to this person. Waits for the email to arrive. */
async function getLinkFromEmail(request: APIRequestContext, email: string): Promise<string> {
  let id: string | undefined;
  await expect(async () => {
    const found = await request.get(`${MAILBOX_URL}/api/v1/search`, {params: {query: `to:"${email}"`}});
    id = (await found.json()).messages[0]?.ID;
    expect(id).toBeTruthy();
  }).toPass(FIRST_VISIT);

  const message = await (await request.get(`${MAILBOX_URL}/api/v1/message/${id}`)).json();
  const href = /href="([^"]+)"/.exec(message.HTML)?.[1];
  if (!href) throw new Error(`No link in the email: ${message.HTML}`);
  return href.replaceAll('&amp;', '&');
}

test('a reset link works once, also in a browser that did not ask for it', async ({page, browser, request}) => {
  // Three pages are compiled on their first visit.
  test.slow();
  const email = await registerNewClient(page);
  await page.context().clearCookies();
  await page.goto('/en/reset-password');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', {name: 'Reset Password'}).click();
  await expect(page.getByText('Check your email for a password reset link.')).toBeVisible(FIRST_VISIT);
  const link = await getLinkFromEmail(request, email);

  const phone = await (await browser.newContext()).newPage();
  await phone.goto(link);
  await expect(phone).toHaveURL(/\/en\/reset-password\/update$/, FIRST_VISIT);
  await phone.getByLabel('New Password', {exact: true}).fill(NEW_PASSWORD);
  await phone.getByLabel('Confirm Password').fill(NEW_PASSWORD);
  await phone.getByRole('button', {name: 'Update Password'}).click();
  await expect(phone).toHaveURL(/\/en\/dashboard\/schedule$/, FIRST_VISIT);

  // Back on the first browser: the new password is the one that works, and the link is spent.
  await page.goto('/en/login');
  await page.getByTestId('login-email-input').fill(email);
  await page.getByTestId('login-password-input').fill(NEW_PASSWORD);
  await page.getByTestId('login-submit-btn').click();
  await expect(page).toHaveURL(/\/en\/dashboard\/schedule$/, FIRST_VISIT);
  await page.context().clearCookies();
  await page.goto(link);
  await expect(page).toHaveURL(/\/en\/reset-password\?error=RESET_LINK_INVALID$/, FIRST_VISIT);
});
