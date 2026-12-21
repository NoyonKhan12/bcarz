import { BadRequestException, Body, Controller, Get, Headers, HttpException, NotFoundException, Param, Post } from '@nestjs/common';
import { Database } from '../database.js';
import { Staff } from '../identity/staff.js';
import { recordAudit } from '../identity/staff-auth.js';
import { requireSameOrigin } from '../identity/same-origin.js';
import { PaymentError, Payments } from '../payments.js';

type Input = Record<string, unknown>;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

@Controller('finance/payments')
export class FinanceController {
  constructor(private readonly database: Database, private readonly staffAuth: Staff, private readonly payments: Payments) {}

  @Post(':id/refunds')
  async createRefund(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string, @Body() input: Input) {
    requireSameOrigin(origin);
    const staff = await this.staffAuth.authenticate(cookie);
    this.staffAuth.requireAdmin(staff);
    if (!uuid.test(id)) throw new NotFoundException();
    const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
    if (reason.length < 3 || reason.length > 500) throw new BadRequestException('INVALID_REFUND_INPUT');
    const amountPaisa = input?.amountPaisa;
    if (amountPaisa !== undefined && (typeof amountPaisa !== 'number' || !Number.isInteger(amountPaisa) || amountPaisa <= 0)) {
      throw new BadRequestException('INVALID_REFUND_INPUT');
    }
    try {
      const refund = await this.payments.createRefund(
        id, staff.id, amountPaisa !== undefined ? BigInt(amountPaisa) : undefined, reason,
      );
      await recordAudit(this.database.pool, staff, 'payment.refund_requested', 'payment_collection', id,
        { refundId: refund.id, amountPaisa: amountPaisa ?? null, reason });
      return refund;
    } catch (error) {
      if (error instanceof PaymentError) throw new HttpException(error.message, error.status);
      throw error;
    }
  }

  @Get(':id/refunds')
  async listRefunds(@Headers('cookie') cookie: string | undefined, @Param('id') id: string) {
    await this.staffAuth.authenticate(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const { rows } = await this.database.pool.query(`
      SELECT id, amount_paisa::text AS "amountPaisa", reason, state, provider_refund_ref AS "providerRefundRef",
        created_at AS "createdAt", updated_at AS "updatedAt"
      FROM refunds WHERE collection_id = $1 ORDER BY created_at DESC
    `, [id]);
    return rows;
  }
}
