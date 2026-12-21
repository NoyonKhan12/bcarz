import { randomUUID } from 'node:crypto';
import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { Payments } from '../src/payments.js';
import type { PaymentGateway, RefundResult, VerifiedPayment } from '../src/payment-gateway.js';
import { reserveQuote } from '../src/reservations.js';
import { insertCustomer, insertQuote, insertRoute, testPool } from './support/fixtures.js';

const pool = testPool();
after(() => pool.end());

class FakeGateway implements PaymentGateway {
  readonly provider = 'fake';
  // Scoped per instance (not a fixed constant) so reconcileBatch's claim query, which is scoped
  // to (provider, merchantScope) across the whole table, never picks up another test's attempts.
  readonly merchantScope = 'fake:' + randomUUID();
  constructor(private readonly nextPayment: (transactionRef: string) => VerifiedPayment | undefined) {}

  async openCheckout({ transactionRef }: { transactionRef: string }) {
    return { checkoutUrl: `https://example.test/pay/${transactionRef}`, methods: [] };
  }

  async findPayments(transactionRef: string): Promise<VerifiedPayment[]> {
    const payment = this.nextPayment(transactionRef);
    return payment ? [payment] : [];
  }

  async requestRefund(): Promise<RefundResult> {
    return { providerRefundRef: 'unused-in-these-tests', status: 'COMPLETED' };
  }

  async findRefund(providerRefundRef: string): Promise<RefundResult> {
    return { providerRefundRef, status: 'COMPLETED' };
  }
}

const testCustomer = (id: string) => ({ id, full_name: 'Test Customer', email: 'test@example.com', phone: '+8801712345678' });

async function heldBooking(totalPaisa = 500000n) {
  const route = await insertRoute(pool, { totalPaisa });
  const customerId = await insertCustomer(pool);
  const quoteId = await insertQuote(pool, customerId, route.rateId);
  const booking = await reserveQuote(pool, customerId, quoteId);
  return { bookingId: booking.id as string, customerId };
}

async function collectionFor(bookingId: string) {
  const { rows } = await pool.query<{ disposition: string }>(`
    SELECT disposition FROM payment_collections
    JOIN payment_obligations ON payment_obligations.id = payment_collections.obligation_id
    WHERE payment_obligations.booking_id = $1
  `, [bookingId]);
  return rows;
}

// advanceBps defaults to 3000 (30%) and totalPaisa to 500000n in heldBooking(), so the advance obligation is 150000n.
const defaultAdvancePaisa = 150000n;

test('flags a verified payment with the wrong amount for finance review instead of confirming', async () => {
  const { bookingId, customerId } = await heldBooking();
  const gateway = new FakeGateway(ref => ({
    transactionRef: ref, validationId: 'v-amount', bankTransactionId: 'bank-amount',
    amountPaisa: 1n, currency: 'BDT', safe: true, currencyMatches: true,
  }));
  const payments = new Payments(pool, gateway);
  await payments.open(bookingId, testCustomer(customerId), undefined);
  await payments.reconcileBatch();

  const collections = await collectionFor(bookingId);
  assert.equal(collections.length, 1);
  assert.equal(collections[0]!.disposition, 'REVIEW_AMOUNT');
  const { rows: [booking] } = await pool.query<{ status: string }>('SELECT status FROM bookings WHERE id = $1', [bookingId]);
  assert.equal(booking!.status, 'HELD');
});

test('posts a verified matching payment, confirms the booking, and queues a confirmation event', async () => {
  const { bookingId, customerId } = await heldBooking();
  const gateway = new FakeGateway(ref => ({
    transactionRef: ref, validationId: 'v-ok', bankTransactionId: 'bank-ok',
    amountPaisa: defaultAdvancePaisa, currency: 'BDT', safe: true, currencyMatches: true,
  }));
  const payments = new Payments(pool, gateway);
  await payments.open(bookingId, testCustomer(customerId), undefined);
  await payments.reconcileBatch();

  const collections = await collectionFor(bookingId);
  assert.equal(collections.length, 1);
  assert.equal(collections[0]!.disposition, 'APPLIED');
  const { rows: [booking] } = await pool.query<{ status: string }>('SELECT status FROM bookings WHERE id = $1', [bookingId]);
  assert.equal(booking!.status, 'CONFIRMED');
  const { rows: [event] } = await pool.query<{ event_type: string }>(
    `SELECT event_type FROM outbox_events WHERE payload->>'bookingId' = $1`, [bookingId],
  );
  assert.equal(event!.event_type, 'booking.confirmed');
});

test('does not reopen reconciliation or duplicate a collection for an already-applied validation id', async () => {
  const { bookingId, customerId } = await heldBooking();
  const gateway = new FakeGateway(ref => ({
    transactionRef: ref, validationId: 'v-dup', bankTransactionId: 'bank-dup',
    amountPaisa: defaultAdvancePaisa, currency: 'BDT', safe: true, currencyMatches: true,
  }));
  const payments = new Payments(pool, gateway);
  await payments.open(bookingId, testCustomer(customerId), undefined);
  const { rows: [attempt] } = await pool.query<{ transaction_ref: string }>(`
    SELECT attempt.transaction_ref FROM payment_attempts attempt
    JOIN payment_obligations obligation ON obligation.id = attempt.obligation_id
    WHERE obligation.booking_id = $1
  `, [bookingId]);
  await payments.reconcileBatch();
  await payments.notify('fake', attempt!.transaction_ref, 'v-dup');

  const collections = await collectionFor(bookingId);
  assert.equal(collections.length, 1);
  assert.equal(collections[0]!.disposition, 'APPLIED');
});
