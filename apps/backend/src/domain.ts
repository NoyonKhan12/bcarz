const banglaDigits = '০১২৩৪৫৬৭৮৯';

export const retiredBookingVehicleClass = 'suv';

export function normalizePhone(value: string): string {
  const digits = value.trim().replace(/[০-৯]/g, digit => String(banglaDigits.indexOf(digit)))
    .replace(/[\s()-]/g, '');
  const normalized = digits.startsWith('01')
    ? '+88' + digits
    : digits.startsWith('8801') ? '+' + digits : digits;
  if (!/^\+8801[3-9][0-9]{8}$/.test(normalized)) {
    throw new RangeError('INVALID_PHONE');
  }
  return normalized;
}

export function splitFare(total: bigint, advanceBps: number) {
  if (total <= 0n || !Number.isInteger(advanceBps) || advanceBps < 1 || advanceBps > 10000) {
    throw new RangeError('INVALID_FARE');
  }
  const advance = (total * BigInt(advanceBps) + 5000n) / 10000n;
  return { total: total.toString(), advance: advance.toString(), balance: (total - advance).toString() };
}
