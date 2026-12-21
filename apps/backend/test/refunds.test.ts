import { randomUUID } from 'node:crypto';
import { strict as assert } from 'node:assert';
import { after, before, test } from 'node:test';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { Payments } from '../src/payments.js';
import type { PaymentGateway, RefundResult, VerifiedPayment } from '../src/payment-gateway.js';
import { hashPassword } from '../src/identity/staff-auth.js';
import { reserveQuote } from '../src/reservations.js';
import { createTestApp, cookieValue } from './support/http.js';
import { insertCustomer, insertQuote, insertRoute, testPool } from './support/fixtures.js';

const ORIGIN = process.env.PUBLIC_ORIGIN!;
const pool = testPool();
let app: INestApplication;

before(async () => { app = await createTestApp(); });
after(async () => { await app.close(); await pool.end(); });

class FakeGateway implements PaymentGateway {
  readonly provider = 'fake';
  readonly merchantScope = 'fake:' + randomUUID();
  refundStatus: RefundResult['status'] = 'PROCESSING';
  constructor(private readonly nextPayment: (transactionRef: string) => VerifiedPayment | undefined) {}

  async openCheckout({ transactionRef }: { transactionRef: string }) {
    return { checkoutUrl: `https://example.test/pay/${transactionRef}`, methods: [] };
  }

  async findPayments(transactionRef: string): Promise<VerifiedPayment[]> {
    const payment = this.nextPayment(transactionRef);
    return payment ? [payment] : [];
  }

  async requestRefund(): Promise<RefundResult> {
    return { providerRefundRef: 'ref-' + randomUUID(), status: 'PROCESSING' };
  }

  async findRefund(providerRefundRef: string): Promise<RefundResult> {
    return { providerRefundRef, status: this.refundStatus };
  }
}

const testCustomer = (id: string) => ({ id, full_name: 'Test Customer', email: 'test@example.com', phone: '+8801712345678' });

async function appliedCollection(totalPaisa = 500000n) {
  const route = await insertRoute(pool, { totalPaisa });
  const customerId = await insertCustomer(pool);
  const quoteId = await insertQuote(pool, customerId, route.rateId);
  const booking = await reserveQuote(pool, customerId, quoteId);
  const gateway = new FakeGateway(ref => ({
    transactionRef: ref, validationId: 'v-' + randomUUID(), bankTransactionId: 'bank-' + randomUUID(),
    amountPaisa: totalPaisa * 3000n / 10000n, currency: 'BDT', safe: true, currencyMatches: true,
  }));
  const payments = new Payments(pool, gateway);
  await payments.open(booking.id as string, testCustomer(customerId), undefined);
  await payments.reconcileBatch();
  const { rows: [collection] } = await pool.query<{ id: string }>(`
    SELECT collection.id FROM payment_collections collection
    JOIN payment_obligations obligation ON obligation.id = collection.obligation_id
    WHERE obligation.booking_id = $1
  `, [booking.id]);
  return { collectionId: collection!.id, gateway, bookingId: booking.id as string };
}

async function staffCookie() {
  const email = `finance-${Date.now()}-${Math.random().toString(36).slice(2)}@bcarz.local`;
  const password = 'correct horse battery staple';
  await pool.query(
    "INSERT INTO staff_users (email, full_name, password_hash, role) VALUES ($1, 'Finance Staffer', $2, 'ADMIN')",
    [email, await hashPassword(password)],
  );
  const login = await request(app.getHttpServer()).post('/v1/ops/auth/login').set('Origin', ORIGIN).send({ email, password });
  assert.equal(login.status, 200);
  return `bcarz_staff_session=${cookieValue(login.headers, 'bcarz_staff_session')}`;
}

test('a finance admin can request a refund, and a second request for the same collection is rejected', async () => {
  const { collectionId } = await appliedCollection();
  const staff = await staffCookie();

  const first = await request(app.getHttpServer())
    .post(`/v1/finance/payments/${collectionId}/refunds`).set('Origin', ORIGIN).set('Cookie', staff)
    .send({ reason: 'Customer cancelled after confirmation' });
  assert.equal(first.status, 201);
  assert.equal(first.body.state, 'APPROVED');

  const second = await request(app.getHttpServer())
    .post(`/v1/finance/payments/${collectionId}/refunds`).set('Origin', ORIGIN).set('Cookie', staff)
    .send({ reason: 'Trying again' });
  assert.equal(second.status, 409);

  const list = await request(app.getHttpServer()).get(`/v1/finance/payments/${collectionId}/refunds`).set('Cookie', staff);
  assert.equal(list.status, 200);
  assert.equal(list.body.length, 1);

  const { rows: [audit] } = await pool.query(
    "SELECT action FROM audit_events WHERE entity = 'payment_collection' AND entity_id = $1 ORDER BY created_at DESC LIMIT 1",
    [collectionId],
  );
  assert.equal(audit!.action, 'payment.refund_requested');
});

test('rejects a refund larger than the collected amount', async () => {
  const { collectionId } = await appliedCollection();
  const staff = await staffCookie();
  const response = await request(app.getHttpServer())
    .post(`/v1/finance/payments/${collectionId}/refunds`).set('Origin', ORIGIN).set('Cookie', staff)
    .send({ reason: 'Too much', amountPaisa: 999999999 });
  assert.equal(response.status, 400);
});

test('processRefundBatch initiates an approved refund and completes it once the provider confirms', async () => {
  const { collectionId, gateway } = await appliedCollection();
  const payments = new Payments(pool, gateway);
  const { rows: [staff] } = await pool.query<{ id: string }>(
    "INSERT INTO staff_users (email, full_name, password_hash, role) VALUES ($1, 'Refund Processor', 'x', 'ADMIN') RETURNING id",
    [`processor-${randomUUID()}@bcarz.local`],
  );
  const refund = await payments.createRefund(collectionId, staff!.id, undefined, 'Service issue');
  assert.equal(refund.state, 'APPROVED');

  await payments.processRefundBatch();
  const { rows: [afterInitiate] } = await pool.query<{ state: string; provider_refund_ref: string }>(
    'SELECT state, provider_refund_ref FROM refunds WHERE id = $1', [refund.id],
  );
  assert.equal(afterInitiate!.state, 'PROCESSING');
  assert.ok(afterInitiate!.provider_refund_ref);

  gateway.refundStatus = 'COMPLETED';
  await payments.processRefundBatch();
  const { rows: [completed] } = await pool.query<{ state: string }>('SELECT state FROM refunds WHERE id = $1', [refund.id]);
  assert.equal(completed!.state, 'COMPLETED');
});

test('completing a trip with an unpaid balance records a BALANCE obligation', async () => {
  const route = await insertRoute(pool, { totalPaisa: 1000000n, advanceBps: 3000 });
  const customerId = await insertCustomer(pool);
  const quoteId = await insertQuote(pool, customerId, route.rateId);
  const booking = await reserveQuote(pool, customerId, quoteId);
  await pool.query("UPDATE bookings SET status = 'IN_PROGRESS' WHERE id = $1", [booking.id]);

  const { rows: [assigned] } = await pool.query<{ resource_id: string }>(
    "SELECT resource_id FROM resource_reservations WHERE booking_id = $1 AND resource_type = 'driver' AND active", [booking.id],
  );
  await pool.query(
    "UPDATE assignments SET state = 'ACCEPTED' WHERE booking_id = $1 AND resource_id = $2", [booking.id, assigned!.resource_id],
  );

  const { recordTripEvent } = await import('../src/dispatch/assignment.js');
  await recordTripEvent(pool, assigned!.resource_id, booking.id as string, { eventType: 'ENDED', clientEventId: randomUUID() });

  const { rows: [balance] } = await pool.query<{ amount_paisa: string }>(
    "SELECT amount_paisa::text FROM payment_obligations WHERE booking_id = $1 AND purpose = 'BALANCE'", [booking.id],
  );
  // total 1,000,000 paisa minus the (never-collected, since this booking never went through
  // Payments.open) advance leaves the full total as the outstanding balance.
  assert.equal(balance!.amount_paisa, '1000000');
});
