import { type Page, expect, test } from '@playwright/test';

async function enterAsGuest(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play with Friends' }).click();
  await expect(page).toHaveURL(/\/games$/);
}

test('landing page presents the product and its three games', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/GameHub/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Good Games.');
  await expect(page.getByText('PlayVerse')).toHaveCount(0);
  for (const name of ['Ludo', 'Word Battle', 'Color Clash']) await expect(page.getByRole('heading', { name, exact: true }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Explore Games' }).first()).toBeVisible();
});

test('registration validates input before calling the server', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Username').fill('x');
  await page.getByLabel('Email').fill('not-an-email');
  await page.getByLabel('Password').fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Username must be at least 3 characters')).toBeVisible();
  await expect(page.getByText('Enter a valid email address')).toBeVisible();
  await expect(page.getByText('Password must be at least 8 characters')).toBeVisible();
});

test('protected pages redirect to sign in', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
});

test('an account can register, see the dashboard and sign out', async ({ page }) => {
  const name = `e2e_${Date.now().toString(36)}`;
  await page.goto('/register');
  await page.getByLabel('Username').fill(name);
  await page.getByLabel('Email').fill(`${name}@example.com`);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(page.getByText('Games played')).toBeVisible();
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login/);
});

test('guest can start Ludo against the AI and roll the dice @responsive', async ({ page }) => {
  await enterAsGuest(page);
  await expect(page.getByRole('heading', { name: 'Ludo', exact: true })).toBeVisible();
  await page.goto('/games/ludo');
  await page.getByRole('button', { name: 'Start match' }).click();
  await expect(page).toHaveURL(/\/room\/[A-Z0-9]{6}$/);
  await expect(page.getByRole('button', { name: /Red token 1/ })).toBeVisible();
  // Wait for our turn (the AI may open), then roll; the server answers with a result.
  await expect(page.getByText('Your turn — roll the dice')).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Roll the dice' }).click();
  await expect(page.getByText('Your turn — roll the dice')).toBeHidden();
  // No horizontal overflow on any viewport.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test('guest can play a Word Battle answer and a Color Clash turn', async ({ page }) => {
  await enterAsGuest(page);
  await page.goto('/games/word-battle');
  await page.getByRole('button', { name: 'Start match' }).click();
  await expect(page.getByText('Round 1/6')).toBeVisible();
  await page.getByLabel('Your answer').fill('zzzzzz');
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByText('Not quite — try again')).toBeVisible();
  await expect(page.getByText('7 attempts left')).toBeHidden(); // feedback replaces the counter
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await page.getByRole('button', { name: 'Leave match' }).click();
  await expect(page).toHaveURL(/\/games$/);

  await page.goto('/games/color-clash');
  await page.getByRole('button', { name: 'Start match' }).click();
  await expect(page.getByRole('list', { name: 'Your hand' }).getByRole('listitem')).toHaveCount(7);
  await expect(page.getByText(/Deck · \d+/)).toBeVisible();
});

test('two players meet in a private room and start a real-time match', async ({ browser }) => {
  const hostCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();
  await enterAsGuest(host);
  await enterAsGuest(guest);

  await host.goto('/games/color-clash');
  await host.getByRole('button', { name: 'Create private room' }).click();
  await expect(host).toHaveURL(/\/room\/[A-Z0-9]{6}$/);
  const code = host.url().split('/').pop()!;
  await expect(host.getByRole('button', { name: 'Start game' })).toBeDisabled();

  // The second player joins with the code, exactly as a friend would.
  await guest.goto('/games');
  await guest.getByLabel('Room code').fill(code);
  await guest.getByRole('button', { name: 'Join' }).click();
  await expect(guest).toHaveURL(new RegExp(`/room/${code}$`));
  await expect(host.getByText('Players · 2/4')).toBeVisible();
  await expect(host.getByText('Waiting for everyone to be ready')).toBeVisible();

  await guest.getByRole('button', { name: "I'm ready" }).click();
  await host.getByRole('button', { name: 'Start game' }).click();

  // Both browsers are now in the same server-run match, each seeing only their own 7 cards.
  for (const p of [host, guest]) await expect(p.getByRole('list', { name: 'Your hand' }).getByRole('listitem')).toHaveCount(7);
  const turns = await Promise.all([host, guest].map((p) => p.getByText(/^Your turn|^No playable card/).count()));
  expect(turns.reduce((a, b) => a + b, 0)).toBe(1); // exactly one of them is to move

  // Table talk reaches the other player in real time.
  await host.getByRole('button', { name: /^Chat/ }).click();
  await host.getByLabel('Message', { exact: true }).fill('good luck over there');
  await host.getByRole('button', { name: 'Send message' }).click();
  await guest.getByRole('button', { name: /^Chat/ }).click();
  await expect(guest.getByText('good luck over there')).toBeVisible();
  await guest.getByRole('button', { name: 'Well played' }).click();
  await expect(host.getByText('Well played')).toHaveCount(2); // the quick-line button and the received message
  await guest.getByRole('button', { name: 'Close chat' }).click();

  // A refresh restores the match from the server.
  await guest.reload();
  await expect(guest.getByRole('list', { name: 'Your hand' }).getByRole('listitem')).toHaveCount(7);
  await hostCtx.close();
  await guestCtx.close();
});
