import type { Pool } from 'pg';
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

function bookingConfirmedMessage(language: string, bookingCode: string): string {
  return language === 'bn'
    ? `আপনার bCarz বুকিং ${bookingCode} নিশ্চিত হয়েছে। ধন্যবাদ।`
    : `Your bCarz booking ${bookingCode} is confirmed. Thank you.`;
}

/** Renders and sends the notification for one outbox event, using the customer's saved language. */
export async function sendOutboxEvent(pool: Pool, event: OutboxEvent): Promise<void> {
  if (event.event_type !== 'booking.confirmed') throw new Error('UNKNOWN_EVENT_TYPE');
  const bookingId = event.payload.bookingId;
  if (typeof bookingId !== 'string') return;
  const { rows: [info] } = await pool.query<{ phone: string; language: string; booking_code: string }>(`
    SELECT customer.phone, customer.preferred_language AS language, 'BC-' || booking.booking_number AS booking_code
    FROM bookings booking JOIN customers customer ON customer.id = booking.customer_id
    WHERE booking.id = $1
  `, [bookingId]);
  if (!info) return;
  await sendSms(info.phone, bookingConfirmedMessage(info.language, info.booking_code));
}
