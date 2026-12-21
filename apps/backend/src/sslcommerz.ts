import type { HostedPaymentMethod, PaymentGateway, RefundResult, VerifiedPayment } from './payment-gateway.js';

type Data = Record<string, unknown>;
type Config = { mode: 'sandbox' | 'live'; storeId: string; password: string; callbackOrigin: string };
const paidStates = new Set(['VALID', 'VALIDATED']);
const providerValue = /^[A-Za-z0-9_-]{1,100}$/;
const channels: readonly [id: string, label: string, category: HostedPaymentMethod['category'], group: string, keys: string[]][] = [
  ['bkash', 'bKash', 'wallet', 'mobilebanking', ['bkash']],
  ['nagad', 'Nagad', 'wallet', 'mobilebanking', ['nagad']],
  ['rocket', 'Rocket', 'wallet', 'mobilebanking', ['dbblmobilebanking', 'rocket']],
  ['upay', 'upay', 'wallet', 'mobilebanking', ['upay']],
  ['visa', 'Visa', 'card', 'visa', ['visacard']],
  ['mastercard', 'Mastercard', 'card', 'master', ['mastercard']],
  ['amex', 'American Express', 'card', 'amex', ['amexcard', 'city_amex']],
  ['nexus', 'DBBL Nexus', 'card', 'othercards', ['dbbl_nexus']],
  ['qcash', 'QCash', 'card', 'othercards', ['qcash']],
  ['citytouch', 'Citytouch', 'bank', 'internetbanking', ['city']],
  ['bank-asia', 'Bank Asia', 'bank', 'internetbanking', ['bankasia']],
];

function hostedUrl(value: unknown, base: string) {
  if (typeof value !== 'string' || value.length > 2048) return;
  try {
    const url = new URL(value);
    if (url.origin === base && !url.username && !url.password) return url;
  } catch { return; }
}

function hostedMethods(data: Data, checkout: URL, base: string): HostedPaymentMethod[] {
  const redirect = hostedUrl(data.redirectGatewayURL, base);
  const session = checkout.searchParams.get('SESSIONKEY');
  if (!redirect || !session || redirect.searchParams.get('SESSIONKEY') !== session ||
      redirect.searchParams.get('cardname') !== '' || !data.gw || typeof data.gw !== 'object') return [];

  const groups = data.gw as Data;
  return channels.flatMap(([id, label, category, group, keys]) => {
    const list = groups[group];
    if (typeof list !== 'string') return [];
    const enabled = new Set(list.toLowerCase().split(',').map(key => key.trim()));
    const key = keys.find(candidate => enabled.has(candidate));
    if (!key) return [];
    const url = new URL(redirect);
    url.searchParams.set('cardname', key);
    return [{ id, label, category, url: url.href }];
  });
}

function origin(input: string | undefined, allowLocal: boolean) {
  try {
    const url = new URL(input ?? '');
    if (url.origin !== input) return;
    if (url.protocol === 'https:' || (allowLocal && url.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(url.hostname))) return url.origin;
  } catch { return; }
}

export function sslcommerzConfig(): Config | undefined {
  const mode = process.env.SSLCOMMERZ_MODE;
  if (mode !== 'live' && mode !== 'sandbox') return;
  const storeId = process.env.SSLCOMMERZ_STORE_ID;
  const password = process.env.SSLCOMMERZ_STORE_PASSWORD;
  const publicOrigin = origin(process.env.PUBLIC_ORIGIN, mode === 'sandbox');
  const callbackOrigin = origin(process.env.SSLCOMMERZ_CALLBACK_ORIGIN || publicOrigin, mode === 'sandbox');
  const demo = process.env.DEMO_CHECKOUT === 'true';
  if (!storeId || !password || !publicOrigin || !callbackOrigin ||
      (mode === 'live' && demo) ||
      (mode === 'sandbox' && (!demo || !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(publicOrigin)))) return;
  return { mode, storeId, password, callbackOrigin };
}

export function formatPaisa(paisa: bigint) {
  return `${paisa / 100n}.${String(paisa % 100n).padStart(2, '0')}`;
}

function parsePaisa(amount: unknown) {
  if (typeof amount !== 'string' || !/^\d{1,12}(\.\d{1,2})?$/.test(amount)) return;
  const [whole, part = ''] = amount.split('.');
  return BigInt(whole) * 100n + BigInt(part.padEnd(2, '0'));
}

export function verifiedPayment(data: Data, transactionRef: string, validationId: string): VerifiedPayment | undefined {
  if (typeof data.status !== 'string' || !paidStates.has(data.status) ||
      data.tran_id !== transactionRef || data.val_id !== validationId ||
      typeof data.bank_tran_id !== 'string' || !providerValue.test(data.bank_tran_id) ||
      typeof data.currency !== 'string' || !/^[A-Z]{3}$/.test(data.currency)) return;
  const amountPaisa = parsePaisa(data.amount);
  if (amountPaisa === undefined) return;
  return {
    transactionRef, validationId, bankTransactionId: data.bank_tran_id, amountPaisa, currency: data.currency,
    safe: data.risk_level === '0' || data.risk_level === 0,
    currencyMatches: data.currency === 'BDT' && data.currency_type === 'BDT' &&
      parsePaisa(data.currency_amount) === amountPaisa,
  };
}

export class SslcommerzGateway implements PaymentGateway {
  readonly provider = 'sslcommerz';
  readonly merchantScope: string;
  private readonly base: string;
  private readonly config: Config;

  constructor(config: Config) {
    this.config = config;
    this.base = config.mode === 'live' ? 'https://securepay.sslcommerz.com' : 'https://sandbox.sslcommerz.com';
    this.merchantScope = config.mode + ':' + config.storeId;
  }

  private async request(path: string, params: Record<string, string>, signal: AbortSignal, method = 'GET'): Promise<Data> {
    const fields = new URLSearchParams({ store_id: this.config.storeId, store_passwd: this.config.password, ...params });
    const url = new URL(path, this.base);
    if (method === 'GET') url.search = fields.toString();
    const response = await fetch(url, { method, body: method === 'POST' ? fields : undefined, signal, redirect: 'error' });
    if (!response.ok) throw new Error('PAYMENT_GATEWAY_UNAVAILABLE');
    const data = await response.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('PAYMENT_GATEWAY_UNAVAILABLE');
    return data;
  }

  async openCheckout({ transactionRef, amountPaisa, name, email, phone }: Parameters<PaymentGateway['openCheckout']>[0]) {
    const callback = this.config.callbackOrigin + '/api/v1/payments/sslcommerz/return';
    const data = await this.request('/gwprocess/v4/api.php', {
      total_amount: formatPaisa(amountPaisa), currency: 'BDT', tran_id: transactionRef,
      success_url: callback, fail_url: callback, cancel_url: callback,
      ipn_url: this.config.callbackOrigin + '/api/v1/webhooks/sslcommerz',
      cus_name: Array.from(name).slice(0, 50).join(''), cus_email: email, cus_phone: phone,
      cus_add1: 'Dhaka', cus_city: 'Dhaka', cus_country: 'Bangladesh',
      shipping_method: 'NO', num_of_item: '1', product_name: 'bCarz trip advance',
      product_category: 'Transport', product_profile: 'non-physical-goods',
    }, AbortSignal.timeout(5500), 'POST');
    const hosted = data.status === 'SUCCESS' && hostedUrl(data.GatewayPageURL, this.base);
    if (!hosted) throw new Error('PAYMENT_GATEWAY_UNAVAILABLE');
    return { checkoutUrl: hosted.href, methods: hostedMethods(data, hosted, this.base) };
  }

  async findPayments(transactionRef: string, knownValidationIds: readonly string[]) {
    const signal = AbortSignal.timeout(24000);
    const data = await this.request('/validator/api/merchantTransIDvalidationAPI.php',
      { tran_id: transactionRef, format: 'json', v: '1' }, signal);
    if (data.APIConnect !== 'DONE') throw new Error('PAYMENT_GATEWAY_UNAVAILABLE');
    if (!Array.isArray(data.element)) return [];
    const verified: VerifiedPayment[] = [];
    const seen = new Set(knownValidationIds);
    for (const item of data.element) {
      if (!item || item.tran_id !== transactionRef || !paidStates.has(item.status) ||
          typeof item.val_id !== 'string' || !providerValue.test(item.val_id) || seen.has(item.val_id)) continue;
      seen.add(item.val_id);
      const result = await this.request('/validator/api/validationserverAPI.php',
        { val_id: item.val_id, format: 'json', v: '1' }, signal);
      const payment = verifiedPayment(result, transactionRef, item.val_id);
      if (!payment) throw new Error('PAYMENT_GATEWAY_UNAVAILABLE');
      verified.push(payment);
    }
    return verified;
  }

  // SSLCOMMERZ v4 refund endpoints; response field names must be re-verified against a live
  // sandbox before going live, like every other provider integration point in this codebase --
  // parsing here is deliberately strict and fails safe (treats anything unexpected as FAILED/
  // unavailable) rather than guessing optimistically about an unconfirmed field.
  async requestRefund({ bankTransactionId, amountPaisa, reason }: Parameters<PaymentGateway['requestRefund']>[0]): Promise<RefundResult> {
    const data = await this.request('/validator/api/refundAPI.php', {
      bank_tran_id: bankTransactionId, refund_amount: formatPaisa(amountPaisa),
      refund_remarks: Array.from(reason).slice(0, 255).join(''), format: 'json',
    }, AbortSignal.timeout(15000), 'POST');
    if (typeof data.refund_ref_id !== 'string' || !providerValue.test(data.refund_ref_id)) {
      throw new Error('PAYMENT_GATEWAY_UNAVAILABLE');
    }
    return { providerRefundRef: data.refund_ref_id, status: data.status === 'success' ? 'PROCESSING' : 'FAILED' };
  }

  async findRefund(providerRefundRef: string): Promise<RefundResult> {
    const data = await this.request('/validator/api/refundQueryAPI.php',
      { refund_ref_id: providerRefundRef, format: 'json' }, AbortSignal.timeout(15000));
    const status = data.status === 'completed' ? 'COMPLETED' : data.status === 'processing' ? 'PROCESSING' : 'FAILED';
    return { providerRefundRef, status };
  }
}
