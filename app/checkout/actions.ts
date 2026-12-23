'use server'

import { redirect } from 'next/navigation'
import { kongLive } from '@/lib/kong'
import { setGuestToken } from '@/lib/guest-session'
import { readSelection } from '@/lib/selection'
import { kongErrorCode, toGuestError } from '@/lib/kong-errors'

/** The shape `crypto.randomUUID()` produces, and nothing else. */
const ATTEMPT_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Where this site lives, for the post-payment return.
 *
 * Explicit rather than derived from the incoming request: the value has
 * to match a declared origin exactly, and a host header is both
 * spoofable and wrong behind a proxy.
 */
const SITE_ORIGIN = process.env.NEXT_PUBLIC_SITE_ORIGIN?.replace(/\/+$/, '')

/**
 * Create the order on the SERVER.
 *
 * Deliberately not from the browser. Order creation is the one call that
 * writes, it carries the guest's name, email and phone, and it is the
 * step you will later want to put a rate limit, a bot check or a payment
 * intent in front of. None of that is possible in a bundle the guest can
 * read and edit.
 *
 * It also sidesteps CORS entirely: a server sends no Origin header, so
 * this works without declaring anything with Kong — unlike the
 * availability and price calls the panel makes from the browser.
 */
export interface TypedValues {
  firstName: string
  lastName: string
  email: string
  phone: string
  specialRequests: string
  /** A discount code, if the guest has one (optional). */
  voucherCode: string
  /** Answers to the operator's own booking questions, by question id. */
  answers: Record<string, string[]>
}

export type CheckoutState =
  | { status: 'idle' }
  | {
      status: 'error'
      message: string
      values: TypedValues
      /**
       * A fresh attempt key, when the old one must not be sent again
       * (Kong already placed an order under it). The form switches to it.
       */
      nextAttemptKey?: string
    }
  | {
      status: 'booked'
      orderReference: string
      bookingReference: string
      requiresApproval: boolean
      organizationName: string
      /** The order's status exactly as Kong reported it, e.g. CONFIRMED. */
      orderStatus: string
    }

export async function createBooking(
  _prev: CheckoutState,
  formData: FormData
): Promise<CheckoutState> {
  // The operator's own booking questions arrive as `cf:<question id>`.
  // A checkbox question can send several values under one name.
  const answers: Record<string, string[]> = {}
  for (const key of new Set(formData.keys())) {
    if (!key.startsWith('cf:')) continue
    const given = formData
      .getAll(key)
      .map(v => String(v).trim())
      .filter(Boolean)
    if (given.length) answers[key.slice(3)] = given
  }

  const values: TypedValues = {
    answers,
    firstName: String(formData.get('firstName') ?? ''),
    lastName: String(formData.get('lastName') ?? ''),
    email: String(formData.get('email') ?? ''),
    phone: String(formData.get('phone') ?? ''),
    specialRequests: String(formData.get('specialRequests') ?? ''),
    voucherCode: String(formData.get('voucherCode') ?? ''),
  }

  /*
    The idempotency key for this checkout attempt, minted when the page
    rendered (app/checkout/page.tsx) and held in the form. A double click,
    or a retry after a dropped connection, sends the same key and Kong
    replays the first answer. A second visit to checkout renders a new
    key, so a second booking for the same slot is a second order, as it
    should be. Nothing about the guest is in it.
  */
  const attemptKey = String(formData.get('attempt') ?? '')
  if (!ATTEMPT_KEY.test(attemptKey)) {
    return { status: 'error', message: 'This page has expired. Please reload it and try again.', values }
  }

  const raw = formData.get('selection')
  if (typeof raw !== 'string') {
    return { status: 'error', message: 'Your selection was lost. Please pick a departure again.', values }
  }

  // The same reader the page used: checks the shape, refuses a
  // selection for any organization but this site's, and one that has
  // already departed.
  const selection = readSelection(raw, kongLive.organizationSlug)
  if (!selection) {
    return { status: 'error', message: 'This departure is no longer available to book here. Please pick a time again.', values }
  }

  const firstName = String(formData.get('firstName') ?? '').trim()
  const lastName = String(formData.get('lastName') ?? '').trim()
  const email = String(formData.get('email') ?? '').trim()
  const phone = String(formData.get('phone') ?? '').trim()
  const specialRequests = String(formData.get('specialRequests') ?? '').trim()
  const voucherCode = String(formData.get('voucherCode') ?? '').trim()

  if (!firstName || !lastName || !email) {
    return { status: 'error', message: 'Please give us a name and an email address.', values }
  }

  // Where the guest pays, if this order needs paying. Set inside the
  // `try`, used after it: see the note above `redirect` at the end.
  let payAt: string | null = null

  try {
    // `kongLive`, the client kept for anything belonging to one guest.
    // The two clients behave the same today, but if caching ever comes
    // back it goes on `kong`, and an order must never be caught in it.
    /*
      IN_FLIGHT means the first press of the button is still being worked
      on in Kong. Wait for it rather than giving up: a second or two later
      the same key returns that first attempt's order.
    */
    const place = () =>
      kongLive.createOrder(
        {
          // Always this site's own business, never one named in a link.
          organizationSlug: kongLive.organizationSlug,
          bookerDetails: {
            firstName,
            lastName,
            email,
            ...(phone ? { phone } : {}),
          },
          booking: {
            productCode: selection.productCode,
            optionId: selection.optionId,
            startDateTime: selection.startTimeUtc,
            endDateTime: selection.endTimeUtc,
            ...(selection.durationMinutes != null
              ? { durationMinutes: selection.durationMinutes }
              : {}),
            pricingItems: selection.pricingSelections.map(p => ({
              pricingTierId: p.pricingTierId,
              quantity: p.quantity,
            })),
            ...(selection.addOnSelections?.length
              ? {
                  addOns: selection.addOnSelections.map(a => ({
                    addOnId: a.addOnId,
                    quantity: a.quantity,
                  })),
                }
              : {}),
            /*
              Answers to the operator's booking questions (pick up point,
              weight, dietary needs). Kong REFUSES an order that leaves a
              required one empty ("Custom field validation failed"), so the
              checkout form asks every question the product has.
            */
            ...(Object.keys(answers).length
              ? {
                  customFieldData: Object.entries(answers).map(
                    ([customFieldId, value]) => ({ customFieldId, value })
                  ),
                }
              : {}),
            ...(specialRequests ? { specialRequests } : {}),
          },
          /*
            Bring the guest back HERE after they pay.

            Without it they finish on Kong's manage page, on a Kong domain —
            which is a strange place to land after booking on this site.

            The ORIGIN must be declared for the organization in Kong under
            Website -> Custom site, the same list that authorises browser
            calls. An undeclared one fails the booking rather than being
            ignored, so this is deliberately absent when unset rather than
            guessed from a request header.
          */
          ...(SITE_ORIGIN ? { returnUrl: `${SITE_ORIGIN}/manage` } : {}),

          /*
            A discount code. It has to exist as a voucher in the operator's
            Kong account; Kong prices the order with it and refuses a code it
            does not know, and that message is shown to the guest.
          */
          ...(voucherCode ? { voucherCode } : {}),

          /*
           * No `surface` is sent.
           *
           * BookingSurface has exactly two values — EMBEDDED_WIDGET (the
           * Kong embed) and WEBSITE (the Kong-HOSTED storefront). A site
           * you built yourself with this package is neither, and sending
           * either one would file the booking under a surface it did not
           * come from. Omitting it leaves the field honest rather than
           * wrong; ask Kong for a value that fits if you need to attribute
           * these bookings.
           */
        },
        { idempotencyKey: attemptKey }
      )
    let placed: Awaited<ReturnType<typeof place>> | undefined
    for (let attempt = 0; ; attempt++) {
      try {
        placed = await place()
        break
      } catch (error) {
        if (kongErrorCode(error) === 'IDEMPOTENCY_KEY_IN_FLIGHT' && attempt < 3) {
          await sleep(1500)
          continue
        }
        throw error
      }
    }
    const result = placed as unknown as {
      guestToken?: string
      order?: {
        orderReference?: string
        bookingReference?: string
        status?: string
        requiresApproval?: boolean
        organizationName?: string
        /** Kong's payment page, present when the order still needs paying. */
        checkoutUrl?: string | null
      }
    }

    /*
      Sign the guest in, right here.

      createOrder mints a guest session, and keeping it means the booking
      is theirs to see and change immediately — and, crucially, that a
      guest returning from the payment processor arrives already signed
      in. That is why nothing has to be appended to `returnUrl`: the
      credential never travels in a URL, where it would sit in browser
      history and leak through Referer headers.
    */
    if (result?.guestToken) await setGuestToken(result.guestToken)

    const order = result?.order
    if (!order?.orderReference) {
      return { status: 'error', message: 'The booking did not come back with a reference. Please contact us before trying again.', values }
    }

    /*
      An order that still needs paying comes back with the address of
      Kong's payment page. Without sending the guest there the order is
      created but never paid: the guest reads "You're booked" and the
      operator sees nothing confirmed.
    */
    if (order.checkoutUrl) {
      payAt = order.checkoutUrl
    } else {
      // Nothing to pay now (free, or waiting for the operator's approval).
      return {
        status: 'booked',
        orderReference: order.orderReference,
        bookingReference: order.bookingReference ?? order.orderReference,
        requiresApproval: Boolean(order.requiresApproval),
        organizationName: order.organizationName ?? '',
        orderStatus: order.status ?? '',
      }
    }
  } catch (error) {
    if (kongErrorCode(error) === 'IDEMPOTENCY_KEY_REUSED') {
      /*
        An order was already placed from this page, and these details
        differ from it (the guest went back after booking and changed
        something). Say so, rather than placing a second order without
        being asked, and hand the form a new key so that pressing the
        button again IS asking.
      */
      console.error(JSON.stringify({ event: 'checkout.createOrder.reused' }))
      return {
        status: 'error',
        message:
          'A booking was already placed from this page. Check your email or Manage booking before booking again. Press the button again to make a second, separate booking.',
        values,
        nextAttemptKey: crypto.randomUUID(),
      }
    }
    if (kongErrorCode(error) === 'IDEMPOTENCY_KEY_IN_FLIGHT') {
      return {
        status: 'error',
        message:
          'Your booking is still being placed. Wait a moment, then check your email or Manage booking before trying again.',
        values,
      }
    }
    /*
      Kong's message goes to the log. The guest sees it only when it is
      about something they can change (the departure filling up, a party
      outside the product's limits, a discount code) and otherwise a plain
      sentence. See lib/kong-errors.ts.
    */
    return {
      status: 'error',
      message: toGuestError(
        error,
        'checkout.createOrder',
        'We could not place this booking. Nothing has been charged. Please try again, or contact us.'
      ).message,
      values,
    }
  }

  /*
    Off to pay. `redirect` works by throwing, so it must sit outside the
    `try` above or the `catch` would swallow it. After paying, Kong sends
    the guest back to `returnUrl` (this site's /manage page).
  */
  redirect(payAt)
}
