import { HttpException, ServiceUnavailableException } from '@nestjs/common';

type VerifyResponse = { sid?: string; status?: string; to?: string; channel?: string };
const verificationSid = /^VE[a-f0-9]{32}$/i;

export async function verifyPhone(
  operation: 'Verifications' | 'VerificationCheck',
  parameters: Record<string, string>,
): Promise<VerifyResponse> {
  const service = process.env.TWILIO_VERIFY_SERVICE_SID;
  const key = process.env.TWILIO_API_KEY;
  const secret = process.env.TWILIO_API_SECRET;
  if (!service || !/^VA[a-f0-9]{32}$/i.test(service) || !key || !secret) {
    throw new ServiceUnavailableException('SMS_NOT_CONFIGURED');
  }
  try {
    const response = await fetch('https://verify.twilio.com/v2/Services/' + service + '/' + operation, {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(parameters),
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 429) throw new HttpException('OTP_RATE_LIMIT', 429);
    if (operation === 'VerificationCheck' && (response.status === 400 || response.status === 404)) {
      return { status: 'rejected' };
    }
    if (!response.ok) throw new ServiceUnavailableException('SMS_UNAVAILABLE');
    const result: VerifyResponse = await response.json();
    if (!result.sid || !verificationSid.test(result.sid) || result.channel !== 'sms') {
      throw new ServiceUnavailableException('SMS_UNAVAILABLE');
    }
    return result;
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException('SMS_UNAVAILABLE');
  }
}
