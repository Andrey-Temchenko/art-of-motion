import {expect, test, type Page} from '@playwright/test';

// Every test signs in by itself: signing out must not end the session the other tests share.
test.use({storageState: {cookies: [], origins: []}, locale: 'en-US'});

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByTestId('login-email-input').fill(process.env.TEST_USER_EMAIL || 'user@test.com');
  await page.getByTestId('login-password-input').fill(process.env.TEST_USER_PASSWORD || 'TestPass123!');
  await page.getByTestId('login-submit-btn').click();
  // The first visit compiles the pages, which takes longer than the default wait.
  await expect(page).toHaveURL(/\/en\/dashboard\/schedule$/, {timeout: 15000});
}

async function signOut(page: Page) {
  await page.getByTestId('user-menu-trigger').click();
  await page.getByTestId('sign-out-btn').click();
}

test.describe('Sign out', () => {
  test('ends the session on this device only, and leads to the home page', async ({page, browser}) => {
    const otherDevice = await browser.newContext({storageState: {cookies: [], origins: []}, locale: 'en-US'});
    const otherPage = await otherDevice.newPage();
    await signIn(otherPage);
    await signIn(page);

    await signOut(page);

    await expect(page).toHaveURL(/\/en$/);
    await expect(page.getByRole('banner').getByRole('button', {name: 'Sign In'})).toBeVisible();
    await page.goto('/en/dashboard/schedule');
    await expect(page).toHaveURL(/\/en\/login\?redirect=/);

    await otherPage.reload();
    await expect(otherPage.getByTestId('user-menu-trigger')).toBeVisible();
    await expect(otherPage).toHaveURL(/\/en\/dashboard\/schedule$/);
    await otherDevice.close();
  });

  test('leads to the home page when the session is already gone', async ({page}) => {
    await signIn(page);
    await page.context().clearCookies();

    await signOut(page);

    await expect(page).toHaveURL(/\/en$/);
    await expect(page.getByRole('banner').getByRole('button', {name: 'Sign In'})).toBeVisible();
  });

  test('says so and stays on the page, still signed in, when the request fails', async ({page}) => {
    await signIn(page);
    await page.route('**/*', route => (route.request().method() === 'POST' ? route.abort() : route.continue()));

    await signOut(page);

    await expect(page.getByText('Something went wrong. Please try again later')).toBeVisible();
    await expect(page).toHaveURL(/\/en\/dashboard\/schedule$/);
    await expect(page.getByTestId('user-menu-trigger')).toBeVisible();
  });
});
