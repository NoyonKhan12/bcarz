import type { Pool } from 'pg';
import { logger } from '../logger.js';
import type { OutboxEvent } from './outbox.js';

async function sendSms(phone: string, body: string): Promise<void> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const from = process.env.TWILIO_SMS_FROM;
  const key = process.env.TWILIO_API_KEY;
  const secret = process.env.TWILIO_API_SECRET;
  if (!accountSid || !from || !key || !secret) throw new Error('SMS_NOT_CONFIGURED');
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: phone, From: from, Body: body }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('SMS_SEND_FAILED');
}

async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.AUTH_EMAIL_FROM;
  if (!key || !from) throw new Error('EMAIL_NOT_CONFIGURED');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, text }),
  });
  if (!response.ok) throw new Error('EMAIL_SEND_FAILED');
}

function bookingConfirmedMessage(language: string, bookingCode: string): string {
  return language === 'bn'
    ? `আপনার bCarz বুকিং ${bookingCode} নিশ্চিত হয়েছে। ধন্যবাদ।`
    : `Your bCarz booking ${bookingCode} is confirmed. Thank you.`;
}

/**
 * Renders and sends the notification for one outbox event, using the customer's saved language.
 * SMS is the required channel (every customer has a phone; a failure here retries the whole
 * event, same as before). Email is a best-effort additional channel only sent when the customer
 * has one on file -- its failure is swallowed rather than thrown, since a retry would otherwise
 * re-send a duplicate SMS the customer already received just to retry the email half.
 */
export async function sendOutboxEvent(pool: Pool, event: OutboxEvent): Promise<void> {
  if (event.event_type !== 'booking.confirmed') throw new Error('UNKNOWN_EVENT_TYPE');
  const bookingId = event.payload.bookingId;
  if (typeof bookingId !== 'string') return;
  const { rows: [info] } = await pool.query<{ phone: string; email: string | null; language: string; booking_code: string }>(`
    SELECT customer.phone, customer.email, customer.preferred_language AS language,
      'BC-' || booking.booking_number AS booking_code
    FROM bookings booking JOIN customers customer ON customer.id = booking.customer_id
    WHERE booking.id = $1
  `, [bookingId]);
  if (!info) return;
  const message = bookingConfirmedMessage(info.language, info.booking_code);
  await sendSms(info.phone, message);
  if (info.email) {
    const subject = info.language === 'bn' ? 'আপনার bCarz বুকিং নিশ্চিত হয়েছে' : 'Your bCarz booking is confirmed';
    await sendEmail(info.email, subject, message).catch(error => {
      logger.warn({ error }, 'outbox email notification failed, SMS already delivered');
    });
  }
}
