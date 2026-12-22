import {expect, test} from '@playwright/test';

import {FIRST_VISIT} from './helpers';

test.use({storageState: {cookies: [], origins: []}, locale: 'en-US'});

test('switching the language changes the whole page, and the sign-in page opened from it', async ({page}) => {
  const header = page.getByRole('banner');

  await page.goto('/en');
  // The heading comes from a server component, the header from a client one.
  await expect(page.getByRole('heading', {name: 'I know the way, because I care'})).toBeVisible();
  await expect(header.getByRole('link', {name: 'About'})).toBeVisible();

  await header.getByRole('button', {name: 'EN', exact: true}).click();
  await page.getByRole('menuitemradio', {name: 'Українська'}).click();

  await expect(page).toHaveURL(/\/uk$/, FIRST_VISIT);
  await expect(page.getByRole('heading', {name: 'Я знаю шлях, бо мені не байдуже'})).toBeVisible();
  await expect(header.getByRole('link', {name: 'Про мене'})).toBeVisible();

  await header.getByRole('button', {name: 'Увійти'}).click();

  await expect(page).toHaveURL(/\/uk\/login$/, FIRST_VISIT);
  await expect(page.getByText('Вже є акаунт?')).toBeVisible();
  await expect(page.getByLabel('Електронна пошта')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Увійти', exact: true})).toBeVisible();
});
