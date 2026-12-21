import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { HostedPaymentSession, PaymentGateway, VerifiedPayment } from './payment-gateway.js';

export class PaymentError extends Error {
  constructor(readonly status: 400 | 404 | 409 | 503, code: string) { super(code); }
}

type Customer = { id: string; full_name: string | null; email: string | null; phone: string };
type Attempt = {
  id: string; transaction_ref: string; checkout_url: string | null; provider: string; merchant_scope: string;
  checkout_methods: HostedPaymentSession['methods'];
};
const receiptEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class Payments {
  constructor(private readonly pool: Pool, private readonly gateway?: PaymentGateway) {}

  get enabled() { return !!this.gateway; }
  private timer?: ReturnType<typeof setInterval>;
  private working?: Promise<void>;

  onModuleInit() {
    if (!this.enabled) return;
    this.timer = setInterval(() => {
      if (this.working) return;
      this.working = this.reconcileBatch()
        .then(() => this.processRefundBatch())
        .catch(() => console.error('Payment reconciliation could not claim work'))
        .finally(() => { this.working = undefined; });
    }, 5000);
    this.timer.unref();
  }

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.working;
  }

  async open(bookingId: string, customer: Customer, requestedEmail: unknown): Promise<HostedPaymentSession> {
    const gateway = this.gateway;
    if (!gateway) throw new PaymentError(503, 'PAYMENT_UNAVAILABLE');
    if (requestedEmail !== undefined && typeof requestedEmail !== 'string') throw new PaymentError(400, 'PAYMENT_EMAIL_REQUIRED');
    const email = (typeof requestedEmail === 'string' ? requestedEmail.trim() : customer.email) ?? '';

    const client = await this.pool.connect();
    const token = randomUUID();
    let attempt: Attempt;
    let amountPaisa: string;
    try {
      await client.query('BEGIN');
      const { rows: [booking] } = await client.query<{ active: boolean; amount: string }>(`
        SELECT (booking.status = 'HELD' AND booking.expires_at > clock_timestamp()
          AND quote.pickup_at > clock_timestamp()
          AND (SELECT count(*) FROM resource_reservations WHERE booking_id = booking.id AND active) = 2) AS active,
          round((quote.snapshot->>'totalPaisa')::numeric * (quote.snapshot->>'advanceBps')::numeric / 10000)::bigint::text AS amount
        FROM bookings booking JOIN quotes quote ON quote.id = booking.quote_id
        WHERE booking.id = $1 AND booking.customer_id = $2 FOR UPDATE OF booking
      `, [bookingId, customer.id]);
      if (!booking) throw new PaymentError(404, 'BOOKING_NOT_FOUND');
      if (!booking.active) throw new PaymentError(409, 'BOOKING_NOT_PAYABLE');
      amountPaisa = booking.amount;
      if (BigInt(amountPaisa) <= 0n) throw new PaymentError(409, 'PAYMENT_NOT_REQUIRED');

      await client.query(`
        INSERT INTO payment_obligations (booking_id, purpose, amount_paisa, currency)
        VALUES ($1, 'ADVANCE', $2, 'BDT') ON CONFLICT (booking_id, purpose) DO NOTHING
      `, [bookingId, amountPaisa]);
      const { rows: [obligation] } = await client.query<{ id: string; under_review: boolean }>(`
        SELECT obligation.id, EXISTS (
          SELECT 1 FROM payment_collections collection WHERE collection.obligation_id = obligation.id
        ) AS under_review
        FROM payment_obligations obligation WHERE booking_id = $1 AND purpose = 'ADVANCE'
      `, [bookingId]);
      if (obligation.under_review) throw new PaymentError(409, 'PAYMENT_UNDER_REVIEW');

      await client.query(`
        INSERT INTO payment_attempts (obligation_id, provider, merchant_scope, transaction_ref)
        VALUES ($1, $2, $3, $4) ON CONFLICT (obligation_id) DO NOTHING
      `, [obligation.id, gateway.provider, gateway.merchantScope, 'BC' + randomBytes(12).toString('hex')]);
      const result = await client.query<Attempt>('SELECT * FROM payment_attempts WHERE obligation_id = $1', [obligation.id]);
      attempt = result.rows[0];
      if (attempt.provider !== gateway.provider || attempt.merchant_scope !== gateway.merchantScope) {
        throw new PaymentError(503, 'PAYMENT_UNAVAILABLE');
      }
      if (attempt.checkout_url) {
        await client.query('COMMIT');
        return { checkoutUrl: attempt.checkout_url, methods: attempt.checkout_methods };
      }
      if (!receiptEmail.test(email) || email.length > 50) throw new PaymentError(400, 'PAYMENT_EMAIL_REQUIRED');
      const claim = await client.query(`
        UPDATE payment_attempts SET open_token = $2, open_after = now() + interval '20 seconds'
        WHERE id = $1 AND open_after <= now()
      `, [attempt.id, token]);
      if (!claim.rowCount) throw new PaymentError(409, 'PAYMENT_STARTING');
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    let session: HostedPaymentSession;
    try {
      session = await gateway.openCheckout({ transactionRef: attempt.transaction_ref, amountPaisa: BigInt(amountPaisa),
        name: customer.full_name ?? 'bCarz customer', phone: customer.phone, email });
    } catch {
      // Keep the opening cooldown. Another request resumes the same merchant transaction.
      throw new PaymentError(503, 'PAYMENT_GATEWAY_UNAVAILABLE');
    }
    const { rows: [opened] } = await this.pool.query<{ payable: boolean }>(`
      UPDATE payment_attempts attempt SET checkout_url = $3, checkout_methods = $4::jsonb, open_token = NULL,
        next_check_at = LEAST(attempt.next_check_at, now())
      FROM payment_obligations obligation JOIN bookings booking ON booking.id = obligation.booking_id
      WHERE attempt.id = $1 AND attempt.open_token = $2 AND attempt.obligation_id = obligation.id
      RETURNING booking.status = 'HELD' AND booking.expires_at > clock_timestamp() AND
        NOT EXISTS (SELECT 1 FROM payment_collections WHERE obligation_id = obligation.id) AS payable
    `, [attempt.id, token, session.checkoutUrl, JSON.stringify(session.methods)]);
    if (!opened) throw new PaymentError(409, 'PAYMENT_STARTING');
    if (!opened.payable) throw new PaymentError(409, 'BOOKING_NOT_PAYABLE');
    return session;
  }

  async notify(provider: string, reference: unknown, validationId: unknown) {
    if (typeof reference !== 'string' || !/^BC[a-f0-9]{24}$/.test(reference)) return;
    const gateway = this.gateway;
    if (!gateway || provider !== gateway.provider) return;
    const { rows: [attempt] } = await this.pool.query<{ booking_id: string }>(`
      SELECT obligation.booking_id FROM payment_attempts attempt
      JOIN payment_obligations obligation ON obligation.id = attempt.obligation_id
      WHERE attempt.provider = $1 AND attempt.merchant_scope = $2 AND attempt.transaction_ref = $3
    `, [provider, gateway.merchantScope, reference]);
    if (!attempt) return;
    await this.pool.query(`
      UPDATE payment_attempts SET next_check_at = LEAST(next_check_at, now()), last_notification_at = now(),
        reconcile_until = GREATEST(reconcile_until, now() + interval '1 hour')
      WHERE provider = $1 AND merchant_scope = $2 AND transaction_ref = $3
        AND (last_notification_at IS NULL OR last_notification_at <= now() - interval '15 seconds')
        AND ($4::text IS NULL OR NOT EXISTS (
          SELECT 1 FROM payment_collections
          WHERE provider = $1 AND merchant_scope = $2 AND validation_id = $4
        ))
    `, [provider, gateway.merchantScope, reference, typeof validationId === 'string' && validationId.length <= 100 ? validationId : null]);
    return attempt.booking_id;
  }

  async reconcileBatch() {
    const gateway = this.gateway;
    if (!gateway) return;
    const token = randomUUID();
    const { rows } = await this.pool.query<{ id: string; transaction_ref: string; known_ids: string[] }>(`
      WITH claimed AS (
        SELECT id FROM payment_attempts
        WHERE provider = $1 AND merchant_scope = $2 AND next_check_at <= now()
          AND next_check_at <= reconcile_until AND (check_lease_until IS NULL OR check_lease_until <= now())
        ORDER BY next_check_at, id LIMIT 4 FOR UPDATE SKIP LOCKED
      )
      UPDATE payment_attempts attempt SET check_token = $3, check_lease_until = now() + interval '60 seconds',
        next_check_at = now() + CASE WHEN attempt.created_at > now() - interval '12 minutes' THEN interval '20 seconds'
          WHEN attempt.created_at > now() - interval '1 hour' THEN interval '3 minutes' ELSE interval '2 hours' END
      FROM claimed WHERE attempt.id = claimed.id RETURNING attempt.id, attempt.transaction_ref,
        ARRAY(SELECT validation_id FROM payment_collections WHERE attempt_id = attempt.id) AS known_ids
    `, [gateway.provider, gateway.merchantScope, token]);

    await Promise.allSettled(rows.map(async attempt => {
      try {
        for (const payment of await gateway.findPayments(attempt.transaction_ref, attempt.known_ids)) {
          await this.record(attempt.id, gateway, payment);
        }
      } catch {
        console.warn('Payment reconciliation will retry', attempt.id);
      } finally {
        await this.pool.query(`
          UPDATE payment_attempts SET check_token = NULL, check_lease_until = NULL
          WHERE id = $1 AND check_token = $2
        `, [attempt.id, token]);
      }
    }));
  }

  private async record(attemptId: string, gateway: PaymentGateway, payment: VerifiedPayment) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: [obligation] } = await client.query<{
        id: string; booking_id: string; amount: string; purpose: string;
      }>(`
        SELECT obligation.id, obligation.booking_id, obligation.amount_paisa::text AS amount, obligation.purpose
        FROM payment_attempts attempt JOIN payment_obligations obligation ON obligation.id = attempt.obligation_id
        JOIN bookings booking ON booking.id = obligation.booking_id
        WHERE attempt.id = $1 AND attempt.provider = $2 AND attempt.merchant_scope = $3 AND attempt.transaction_ref = $4
        FOR UPDATE OF booking
      `, [attemptId, gateway.provider, gateway.merchantScope, payment.transactionRef]);
      if (!obligation) throw new Error('PAYMENT_ATTEMPT_NOT_FOUND');
      const { rows: [state] } = await client.query<{ active: boolean; applied: boolean }>(`
        SELECT (booking.status = 'HELD' AND booking.expires_at > clock_timestamp()
          AND (SELECT count(*) FROM resource_reservations WHERE booking_id = booking.id AND active) = 2
          AND quote.pickup_at > clock_timestamp()) AS active,
          EXISTS (SELECT 1 FROM payment_collections WHERE obligation_id = $2 AND disposition = 'APPLIED') AS applied
        FROM bookings booking JOIN quotes quote ON quote.id = booking.quote_id WHERE booking.id = $1
      `, [obligation.booking_id, obligation.id]);
      const disposition = !payment.currencyMatches || payment.amountPaisa !== BigInt(obligation.amount) ? 'REVIEW_AMOUNT'
        : !payment.safe ? 'REVIEW_RISK'
        : state.applied ? 'REVIEW_DUPLICATE'
        : !state.active || obligation.purpose !== 'ADVANCE' ? 'REVIEW_LATE'
        : 'APPLIED';
      const inserted = await client.query(`
        INSERT INTO payment_collections (obligation_id, attempt_id, provider, merchant_scope,
          validation_id, bank_transaction_id, amount_paisa, currency, disposition)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING
      `, [obligation.id, attemptId, gateway.provider, gateway.merchantScope, payment.validationId,
        payment.bankTransactionId, payment.amountPaisa.toString(), payment.currency, disposition]);
      if (inserted.rowCount && disposition === 'APPLIED') {
        await client.query("UPDATE bookings SET status = 'CONFIRMED' WHERE id = $1", [obligation.booking_id]);
        await client.query(`
          INSERT INTO outbox_events (event_key, event_type, payload)
          VALUES ('booking.confirmed:' || $1::text, 'booking.confirmed', jsonb_build_object('bookingId', $1::text))
          ON CONFLICT (event_key) DO NOTHING
        `, [obligation.booking_id]);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Creating a refund through the finance-gated endpoint is itself the approval step for pilot
   * scope. Reserves the refundable amount under a lock (the partial unique index on
   * collection_id) so the same collection can't be refunded twice in parallel.
   */
  async createRefund(collectionId: string, staffId: string, requestedAmountPaisa: bigint | undefined, reason: string) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: [collection] } = await client.query<{ obligation_id: string; amount_paisa: string }>(`
        SELECT obligation_id, amount_paisa::text FROM payment_collections WHERE id = $1 AND disposition = 'APPLIED' FOR UPDATE
      `, [collectionId]);
      if (!collection) throw new PaymentError(404, 'COLLECTION_NOT_FOUND');
      const collectedAmount = BigInt(collection.amount_paisa);
      const amountPaisa = requestedAmountPaisa ?? collectedAmount;
      if (amountPaisa <= 0n || amountPaisa > collectedAmount) throw new PaymentError(400, 'INVALID_REFUND_AMOUNT');
      const { rows: [refund] } = await client.query<{ id: string; state: string }>(`
        INSERT INTO refunds (obligation_id, collection_id, amount_paisa, reason, requested_by)
        VALUES ($1, $2, $3, $4, $5) RETURNING id, state
      `, [collection.obligation_id, collectionId, amountPaisa.toString(), reason, staffId]);
      await client.query('COMMIT');
      return refund;
    } catch (error) {
      await client.query('ROLLBACK');
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
        throw new PaymentError(409, 'REFUND_ALREADY_PENDING');
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async processRefundBatch() {
    const gateway = this.gateway;
    if (!gateway) return;
    const { rows: toInitiate } = await this.pool.query<{ id: string; bank_transaction_id: string; amount_paisa: string; reason: string }>(`
      SELECT refund.id, collection.bank_transaction_id, refund.amount_paisa::text, refund.reason
      FROM refunds refund JOIN payment_collections collection ON collection.id = refund.collection_id
      WHERE refund.state = 'APPROVED' AND collection.provider = $1 AND collection.merchant_scope = $2
      ORDER BY refund.created_at LIMIT 5 FOR UPDATE OF refund SKIP LOCKED
    `, [gateway.provider, gateway.merchantScope]);
    await Promise.allSettled(toInitiate.map(async refund => {
      try {
        const result = await gateway.requestRefund({
          bankTransactionId: refund.bank_transaction_id, amountPaisa: BigInt(refund.amount_paisa), reason: refund.reason,
        });
        await this.pool.query('UPDATE refunds SET state = $2, provider_refund_ref = $3, updated_at = now() WHERE id = $1',
          [refund.id, result.status === 'FAILED' ? 'FAILED' : 'PROCESSING', result.providerRefundRef]);
      } catch {
        console.warn('Refund initiation will retry', refund.id);
      }
    }));

    const { rows: toPoll } = await this.pool.query<{ id: string; provider_refund_ref: string }>(`
      SELECT refund.id, refund.provider_refund_ref FROM refunds refund
      JOIN payment_collections collection ON collection.id = refund.collection_id
      WHERE refund.state = 'PROCESSING' AND collection.provider = $1 AND collection.merchant_scope = $2
      ORDER BY refund.updated_at LIMIT 5 FOR UPDATE OF refund SKIP LOCKED
    `, [gateway.provider, gateway.merchantScope]);
    await Promise.allSettled(toPoll.map(async refund => {
      try {
        const result = await gateway.findRefund(refund.provider_refund_ref);
        if (result.status !== 'PROCESSING') {
          await this.pool.query('UPDATE refunds SET state = $2, updated_at = now() WHERE id = $1', [refund.id, result.status]);
        }
      } catch {
        console.warn('Refund status check will retry', refund.id);
      }
    }));
  }
}
