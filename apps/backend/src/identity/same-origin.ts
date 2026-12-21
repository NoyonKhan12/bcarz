import { ForbiddenException } from '@nestjs/common';

/** Rejects a state-changing request whose Origin header does not exactly match PUBLIC_ORIGIN. */
export function requireSameOrigin(origin: string | undefined): void {
  if (!origin || origin !== process.env.PUBLIC_ORIGIN) throw new ForbiddenException('INVALID_ORIGIN');
}
