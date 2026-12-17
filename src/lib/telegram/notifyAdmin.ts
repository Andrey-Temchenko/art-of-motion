import {after} from 'next/server';

import {telegramConfig} from '@/config/telegram';

/**
 * Sends the message once the response is finished: the client does not wait for Telegram, and the
 * hosting keeps the work alive after the response, up to the route's time limit. `after` throws
 * outside a request, so it is called here and not in the services: the database tests call those
 * directly, with this module mocked.
 */
export function notifyAdmin(text: string): void {
  const token = telegramConfig.botToken;
  const chatId = telegramConfig.adminChatId;

  if (!token || !chatId) {
    console.error('Telegram admin notification skipped: env vars missing');
    return;
  }

  after(() => sendMessage(token, chatId, text));
}

async function sendMessage(token: string, chatId: string, text: string): Promise<void> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML'
      })
    });

    if (!res.ok) {
      const body = await res.text();
      console.error('Telegram notification failed:', res.status, body);
    }
  } catch (err) {
    // We never throw error outside - notification failure shouldn't break the booking/cancellation flow
    console.error('Telegram notification error:', err);
  }
}
