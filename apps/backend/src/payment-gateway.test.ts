import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatPaisa, SslcommerzGateway, verifiedPayment } from './sslcommerz.ts';

const data = {
  status: 'VALIDATED', tran_id: 'BC-test', val_id: 'validation-1', bank_tran_id: 'bank-1',
  amount: '1234.56', currency: 'BDT', currency_amount: '1234.56', currency_type: 'BDT', risk_level: '0',
};
const config = { mode: 'sandbox' as const, storeId: 'test-store', password: 'test-password', callbackOrigin: 'https://example.test' };

test('verifies identity, exact paisa, both currency fields and provider risk', () => {
  assert.equal(formatPaisa(123456n), '1234.56');
  const parsed = verifiedPayment(data, 'BC-test', 'validation-1');
  assert.equal(parsed?.amountPaisa, 123456n);
  assert.equal(parsed?.safe, true);
  assert.equal(parsed?.currencyMatches, true);
  assert.equal(verifiedPayment(data, 'different', data.val_id), undefined);
  assert.equal(verifiedPayment(data, data.tran_id, 'different'), undefined);
  assert.equal(verifiedPayment({ ...data, status: 'FAILED' }, data.tran_id, data.val_id), undefined);
  assert.equal(verifiedPayment({ ...data, amount: '1234.567' }, data.tran_id, data.val_id), undefined);
  assert.equal(verifiedPayment({ ...data, risk_level: '1' }, data.tran_id, data.val_id)?.safe, false);
  assert.equal(verifiedPayment({ ...data, currency_type: 'USD' }, data.tran_id, data.val_id)?.currencyMatches, false);
  assert.equal(verifiedPayment({ ...data, currency_amount: '10' }, data.tran_id, data.val_id)?.currencyMatches, false);
});

test('checkout sends server-owned amount and allows only its own hosted origin', async t => {
  const gateway = new SslcommerzGateway(config);
  const expected = 'https://sandbox.sslcommerz.com/gwprocess/v4/gw.php?session=test';
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ status: 'SUCCESS', GatewayPageURL: expected }));
  const input = { transactionRef: data.tran_id, amountPaisa: 123456n, name: 'Customer', email: 'customer@example.test', phone: '+8801700000000' };
  assert.deepEqual(await gateway.openCheckout(input), { checkoutUrl: expected, methods: [] });
  const [url, request] = fetch.mock.calls[0].arguments as unknown as [URL, RequestInit];
  assert.equal(url.href, 'https://sandbox.sslcommerz.com/gwprocess/v4/api.php');
  assert.equal(request.redirect, 'error');
  const form = request.body as URLSearchParams;
  assert.equal(form.get('total_amount'), '1234.56');
  assert.equal(form.get('ipn_url'), 'https://example.test/api/v1/webhooks/sslcommerz');
  fetch.mock.mockImplementation(async () => Response.json({ status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com.example.test/pay' }));
  await assert.rejects(gateway.openCheckout(input), /PAYMENT_GATEWAY_UNAVAILABLE/);
});

test('lists enabled methods on the same hosted session and falls back on invalid templates', async t => {
  const gateway = new SslcommerzGateway(config);
  const checkoutUrl = 'https://sandbox.sslcommerz.com/gwprocess/v4/gw.php?SESSIONKEY=same';
  const redirectGatewayURL = 'https://sandbox.sslcommerz.com/gwprocess/v4/bankgw/indexhtml.php?SESSIONKEY=same&cardname=';
  const input = { transactionRef: data.tran_id, amountPaisa: 123456n, name: 'Customer', email: 'customer@example.test', phone: '+8801700000000' };
  const response = { status: 'SUCCESS', GatewayPageURL: checkoutUrl, redirectGatewayURL,
    gw: { mobilebanking: 'bkash,nagad,dbblmobilebanking', visa: 'visacard', internetbanking: 'bankasia' } };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(response));
  const session = await gateway.openCheckout(input);
  assert.deepEqual(session.methods.map(method => method.id), ['bkash', 'nagad', 'rocket', 'visa', 'bank-asia']);
  assert.equal(new URL(session.methods[1].url).searchParams.get('cardname'), 'nagad');
  fetch.mock.mockImplementation(async () => Response.json({ ...response, redirectGatewayURL: redirectGatewayURL.replace('same', 'different') }));
  assert.deepEqual(await gateway.openCheckout(input), { checkoutUrl, methods: [] });
  fetch.mock.mockImplementation(async () => Response.json({ ...response, redirectGatewayURL: redirectGatewayURL.replace('sslcommerz.com', 'example.test') }));
  assert.deepEqual(await gateway.openCheckout(input), { checkoutUrl, methods: [] });
});

test('reconciliation verifies paid items independently of browser callbacks', async t => {
  const gateway = new SslcommerzGateway(config);
  const fetch = t.mock.method(globalThis, 'fetch', async (url: URL) =>
    url.pathname.endsWith('merchantTransIDvalidationAPI.php')
      ? Response.json({ APIConnect: 'DONE', element: [data, data, { ...data, status: 'FAILED' }] })
      : Response.json(data));
  assert.equal((await gateway.findPayments(data.tran_id, [])).length, 1);
  assert.equal(fetch.mock.calls.length, 2);
  assert.equal((await gateway.findPayments(data.tran_id, [data.val_id])).length, 0);
  assert.equal(fetch.mock.calls.length, 3);
});
