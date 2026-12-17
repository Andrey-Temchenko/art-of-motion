import {after} from 'next/server';

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {telegramConfig} from '@/config/telegram';

import {notifyAdmin} from './notifyAdmin';

vi.mock('next/server', () => ({after: vi.fn()}));
vi.mock('@/config/telegram', () => ({telegramConfig: {}}));

const fetchMock = vi.fn<typeof fetch>();

/** Plays the end of the response: runs what was scheduled through `after`. */
async function finishResponse(): Promise<void> {
  for (const [task] of vi.mocked(after).mock.calls) {
    await (typeof task === 'function' ? task() : task);
  }
}

describe('notifyAdmin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(telegramConfig, {botToken: 'bot-token', adminChatId: '42'});
    fetchMock.mockReset().mockResolvedValue(new Response('{"ok":true}'));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends the message only once the response is finished', async () => {
    notifyAdmin('<b>New booking</b>');

    expect(fetchMock).not.toHaveBeenCalled();

    await finishResponse();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.telegram.org/botbot-token/sendMessage');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({chat_id: '42', text: '<b>New booking</b>', parse_mode: 'HTML'});
    expect(console.error).not.toHaveBeenCalled();
  });

  it('logs a failed request and does not throw', async () => {
    const networkError = new TypeError('fetch failed');
    fetchMock.mockRejectedValue(networkError);

    notifyAdmin('text');

    await expect(finishResponse()).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledExactlyOnceWith('Telegram notification error:', networkError);
  });

  it('logs the answer of a refused request and does not throw', async () => {
    const answer = '{"ok":false,"description":"Forbidden: bot was blocked by the user"}';
    fetchMock.mockResolvedValue(new Response(answer, {status: 403}));

    notifyAdmin('text');

    await expect(finishResponse()).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledExactlyOnceWith('Telegram notification failed:', 403, answer);
  });

  it.each([
    ['bot token', {botToken: undefined}],
    ['admin chat id', {adminChatId: undefined}]
  ])('logs a missing %s and sends nothing', async (_setting, missing) => {
    Object.assign(telegramConfig, missing);

    notifyAdmin('text');
    await finishResponse();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledExactlyOnceWith('Telegram admin notification skipped: env vars missing');
  });
});
