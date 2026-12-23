import { StorefrontGraphQLError } from '@bookwithkong/storefront'

/**
 * What a guest reads when Kong says no.
 *
 * Kong's own messages are written for whoever called the API, and that is
 * not always the guest: "Organization not found", "Product not found:
 * sunset-2", a stack of validation detail. Shown as they are, they read
 * as a broken site. So the raw message goes to the server log, where the
 * operator can find it, and the guest gets a sentence they can act on.
 *
 * Two kinds of message are passed through, because a guest can do
 * something about them and Kong words them better than a generic line
 * would: the departure being full or no longer offered, and the party or
 * discount code not fitting the product's rules. Anything else, including
 * anything that names an id, a slug or the organization, is replaced.
 */

/** Messages a guest can act on, as Kong writes them. */
const GUEST_ACTIONABLE =
  /(full|capacity|sold out|fully booked|no longer available|not available|unavailable|spots? left|seats? left|remaining|minimum|maximum|at least|at most|in advance|cut-?off|too (late|soon)|voucher|discount|promo|coupon|expired|surname|last name)/i

/** Words that mean the message was written for a developer, not a guest. */
const INTERNAL =
  /(organi[sz]ation|slug|graphql|internal|undefined|null|uuid|database|stripe|airwallex|xendit|hitpay|braintree|billplz|provider|token|idempotency|\bid\b|[0-9a-f]{8}-[0-9a-f]{4}-)/i

export interface GuestError {
  /** What the guest reads. */
  message: string
  /** Kong's code, when it sent one. */
  code?: string
}

/** The code Kong put on a failure, if it put one. */
export function kongErrorCode(error: unknown): string | undefined {
  return error instanceof StorefrontGraphQLError ? error.code : undefined
}

/**
 * Turn a failure from Kong into guest-facing copy, and log the original.
 *
 * `context` names the step (e.g. "checkout.createOrder") so a log search
 * finds every failure of one kind.
 */
export function toGuestError(
  error: unknown,
  context: string,
  fallback: string
): GuestError {
  const code = kongErrorCode(error)
  const raw = error instanceof Error ? error.message : String(error)

  console.error(
    JSON.stringify({ event: `${context}.failed`, code: code ?? null, message: raw })
  )

  if (code === 'RATE_LIMITED' || /too many (login )?attempts/i.test(raw)) {
    return {
      code,
      message:
        'Too many tries in a short time. Please wait 15 minutes and try again, or use the link in your confirmation email.',
    }
  }

  /*
    Sentence by sentence, because one message can mix the two: "This
    session is full. Choose another time, or a staff member may admit the
    booking with acknowledgeCapacitySqueeze." The guest gets the first
    sentence; the second is for operators and their tools.
  */
  const sentences = (raw.split('\n')[0].match(/[^.!?]+[.!?]?/g) ?? [])
    .map(s => s.trim())
    .filter(Boolean)
  const kept: string[] = []
  for (const sentence of sentences) {
    if (INTERNAL.test(sentence) || /[a-z][A-Z]/.test(sentence)) break
    kept.push(sentence)
  }
  const message = kept.join(' ')
  if (message && message.length <= 200 && GUEST_ACTIONABLE.test(message)) {
    return { code, message }
  }
  return { code, message: fallback }
}
