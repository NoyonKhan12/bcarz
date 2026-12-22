import { BadRequestException, Controller, Get, Headers, Query } from '@nestjs/common';
import { ApiQuery } from '@nestjs/swagger';
import { Database } from '../database.js';
import { Staff } from '../identity/staff.js';
import type { StaffIdentity } from '../identity/staff-auth.js';

@Controller('ops')
export class ReportingController {
  constructor(private readonly database: Database, private readonly staffAuth: Staff) {}

  private async staff(cookie: string | undefined): Promise<StaffIdentity> {
    return this.staffAuth.authenticate(cookie);
  }

  @Get('metrics')
  async metrics(@Headers('cookie') cookie: string | undefined) {
    await this.staff(cookie);
    const daySeries = `WITH days AS (
      SELECT generate_series((now() AT TIME ZONE 'Asia/Dhaka')::date - 13,
        (now() AT TIME ZONE 'Asia/Dhaka')::date, interval '1 day')::date AS day
    )`;
    const moneySources = `(SELECT amount_paisa, recorded_at AS at FROM payment_collections WHERE disposition = 'APPLIED'
      UNION ALL SELECT amount_paisa, created_at FROM demo_collections)`;
    const [series, revenue, totals] = await Promise.all([
      this.database.pool.query<{ day: string; created: string; cancelled: string }>(`
        ${daySeries}
        SELECT to_char(d.day, 'YYYY-MM-DD') AS day, count(b.id) AS created,
          count(b.id) FILTER (WHERE b.status = 'CANCELLED') AS cancelled
        FROM days d LEFT JOIN bookings b ON (b.created_at AT TIME ZONE 'Asia/Dhaka')::date = d.day
        GROUP BY d.day ORDER BY d.day
      `),
      this.database.pool.query<{ day: string; paisa: string }>(`
        ${daySeries}, money AS (${moneySources})
        SELECT to_char(d.day, 'YYYY-MM-DD') AS day, COALESCE(sum(m.amount_paisa), 0)::text AS paisa
        FROM days d LEFT JOIN money m ON (m.at AT TIME ZONE 'Asia/Dhaka')::date = d.day
        GROUP BY d.day ORDER BY d.day
      `),
      this.database.pool.query<Record<string, string | null>>(`
        SELECT
          (SELECT count(*) FROM bookings WHERE created_at >= now() - interval '7 days') AS created7d,
          (SELECT count(*) FROM bookings WHERE created_at >= now() - interval '14 days'
            AND created_at < now() - interval '7 days') AS "createdPrior7d",
          (SELECT count(*) FROM bookings WHERE created_at >= now() - interval '7 days'
            AND status = 'CANCELLED') AS cancelled7d,
          (SELECT count(*) FROM bookings WHERE created_at >= now() - interval '14 days'
            AND created_at < now() - interval '7 days' AND status = 'CANCELLED') AS "cancelledPrior7d",
          (SELECT COALESCE(sum(amount_paisa), 0)::text FROM ${moneySources} m
            WHERE m.at >= now() - interval '30 days') AS collected30d,
          (SELECT COALESCE(sum(amount_paisa), 0)::text FROM ${moneySources} m
            WHERE m.at >= now() - interval '60 days' AND m.at < now() - interval '30 days') AS "collectedPrior30d",
          (SELECT COALESCE(round(avg((quote.snapshot->>'totalPaisa')::numeric)), 0)::bigint::text
            FROM bookings booking JOIN quotes quote ON quote.id = booking.quote_id
            WHERE booking.created_at >= now() - interval '30 days') AS "avgFare30d",
          (SELECT count(*) FROM payment_obligations obligation
            JOIN bookings booking ON booking.id = obligation.booking_id
            WHERE booking.created_at >= now() - interval '30 days') AS obligations30d,
          (SELECT count(*) FROM payment_obligations obligation
            JOIN bookings booking ON booking.id = obligation.booking_id
            JOIN payment_collections collection ON collection.obligation_id = obligation.id
              AND collection.disposition = 'APPLIED'
            WHERE booking.created_at >= now() - interval '30 days') AS "obligationsPaid30d",
          (SELECT COALESCE(sum(EXTRACT(EPOCH FROM (LEAST(upper(reservation.occupied_window), now())
            - GREATEST(lower(reservation.occupied_window), now() - interval '7 days'))) / 3600), 0)
            FROM resource_reservations reservation
            JOIN bookings booking ON booking.id = reservation.booking_id
            WHERE reservation.active AND reservation.resource_type = 'vehicle'
              AND reservation.occupied_window && tstzrange(now() - interval '7 days', now(), '[)')
              AND booking.status <> 'CANCELLED') AS "vehicleHours7d",
          (SELECT count(*) FROM resources WHERE enabled AND kind = 'vehicle') AS "vehiclesEnabled",
          (SELECT count(*) FROM resources WHERE kind = 'vehicle') AS "vehiclesTotal",
          (SELECT count(*) FROM bookings WHERE status = 'HELD' AND expires_at > now()
            AND expires_at <= now() + interval '1 hour') AS "expiringHolds",
          (SELECT count(*) FROM bookings WHERE status = 'HELD' AND expires_at > now()) AS "activeHolds",
          (SELECT count(*) FROM bookings live JOIN quotes quote ON quote.id = live.quote_id
            WHERE live.status IN ('HELD', 'CONFIRMED', 'IN_PROGRESS')
              AND quote.pickup_at >= now() AND quote.pickup_at < now() + interval '24 hours') AS "pickupsNext24h"
      `),
    ]);
    const t = totals.rows[0];
    const vehiclesEnabled = Number(t.vehiclesEnabled);
    const obligations30d = Number(t.obligations30d);
    const obligationsPaid30d = Number(t.obligationsPaid30d);
    return {
      series: series.rows.map(row => ({ day: row.day, created: Number(row.created), cancelled: Number(row.cancelled) })),
      revenue: revenue.rows.map(row => ({ day: row.day, paisa: row.paisa })),
      totals: {
        created7d: Number(t.created7d), createdPrior7d: Number(t.createdPrior7d),
        cancelled7d: Number(t.cancelled7d), cancelledPrior7d: Number(t.cancelledPrior7d),
        collected30d: t.collected30d ?? '0', collectedPrior30d: t.collectedPrior30d ?? '0',
        avgFare30d: t.avgFare30d ?? '0',
        checkoutCompletionPct: obligations30d > 0 ? Math.round(obligationsPaid30d / obligations30d * 100) : null,
        utilizationPct: vehiclesEnabled > 0
          ? Math.min(100, Math.round(Number(t.vehicleHours7d ?? 0) / (vehiclesEnabled * 24 * 7) * 100)) : 0,
        vehiclesEnabled, vehiclesTotal: Number(t.vehiclesTotal),
        expiringHolds: Number(t.expiringHolds), activeHolds: Number(t.activeHolds),
        pickupsNext24h: Number(t.pickupsNext24h),
      },
    };
  }

  @Get('outbox')
  @ApiQuery({ name: 'state', required: false })
  async outbox(@Headers('cookie') cookie: string | undefined, @Query('state') state?: string) {
    await this.staff(cookie);
    if (state !== undefined && !['pending', 'failed', 'completed'].includes(state)) throw new BadRequestException('INVALID_STATE_FILTER');
    const { rows } = await this.database.pool.query(`
      SELECT event.id, event.event_key AS "eventKey", event.event_type AS "eventType", event.payload,
        event.due_at AS "dueAt", event.lease_until AS "leaseUntil", event.attempts,
        event.completed_at AS "completedAt", event.failed_at AS "failedAt"
      FROM outbox_events event
      WHERE ($1::text IS NULL OR ($1 = 'pending' AND event.completed_at IS NULL AND event.failed_at IS NULL)
        OR ($1 = 'failed' AND event.failed_at IS NOT NULL) OR ($1 = 'completed' AND event.completed_at IS NOT NULL))
      ORDER BY event.due_at DESC, event.id DESC LIMIT 50
    `, [state ?? null]);
    return rows;
  }
}
