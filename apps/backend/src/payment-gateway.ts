export interface VerifiedPayment {
  transactionRef: string;
  validationId: string;
  bankTransactionId: string;
  amountPaisa: bigint;
  currency: string;
  safe: boolean;
  currencyMatches: boolean;
}

export interface HostedPaymentMethod {
  id: string;
  label: string;
  category: 'wallet' | 'card' | 'bank';
  url: string;
}

export interface HostedPaymentSession {
  checkoutUrl: string;
  methods: HostedPaymentMethod[];
}

export interface RefundResult {
  providerRefundRef: string;
  status: 'PROCESSING' | 'COMPLETED' | 'FAILED';
}

export interface PaymentGateway {
  readonly provider: string;
  readonly merchantScope: string;
  openCheckout(input: { transactionRef: string; amountPaisa: bigint; name: string; email: string; phone: string }): Promise<HostedPaymentSession>;
  findPayments(transactionRef: string, knownValidationIds: readonly string[]): Promise<VerifiedPayment[]>;
  requestRefund(input: { bankTransactionId: string; amountPaisa: bigint; reason: string }): Promise<RefundResult>;
  findRefund(providerRefundRef: string): Promise<RefundResult>;
}
