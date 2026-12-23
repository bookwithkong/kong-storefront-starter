'use client'

import { useActionState, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Callout } from '@/components/ui/callout'
import { Field, SelectField, TextareaField } from '@/components/ui/field'
import type { BookingQuestion } from '@/lib/kong'
import { rememberBooking } from '@/lib/recent-bookings'
import { createBooking, type CheckoutState } from './actions'

export function CheckoutForm({
  selection,
  attemptKey,
  productName,
  questions,
}: {
  selection: string
  /**
   * This checkout attempt's idempotency key, minted when the page
   * rendered. Sent with every press of the button, so a double click or
   * a retry places one order, not two.
   */
  attemptKey: string
  /** The operator's own booking questions for this product, from Kong. */
  questions: BookingQuestion[]
  /** Shown in the "booked on this device" list on a later visit. */
  productName: string
}) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(
    createBooking,
    { status: 'idle' }
  )

  /*
   * Keep what the guest typed when the server rejects the booking.
   *
   * These are uncontrolled inputs inside a form that re-renders on the
   * action's result, so without defaultValue every field empties on an
   * error — the guest re-types their name and email to read the message
   * again. `values` comes back on the error state for exactly this.
   */
  const typed = state.status === 'error' ? state.values : undefined

  /*
    The key to send. It only changes when the server says the old one is
    spent (an order was already placed under it): from then on, pressing
    the button is a deliberate second booking. Adjusted during render, as
    React recommends for state derived from a changing input.
  */
  const [key, setKey] = useState(attemptKey)
  const nextKey = state.status === 'error' ? state.nextAttemptKey : undefined
  if (nextKey && nextKey !== key) setKey(nextKey)

  /*
    Remember the reference as soon as the booking exists, so a guest who
    closes the tab — or goes off to a payment processor — can find it
    again without their confirmation email.

    In an effect rather than during render: this writes to localStorage,
    which is a side effect and unavailable on the server.
  */
  useEffect(() => {
    if (state.status === 'booked') {
      rememberBooking({
        reference: state.orderReference,
        label: productName,
      })
    }
  }, [state, productName])

  if (state.status === 'booked') {
    return (
      <Callout
        tone="positive"
        // Only say "Confirmed" when Kong says so. Anything else is an
        // order that has been received but is not final yet.
        eyebrow={/CONFIRM|PAID|COMPLETE/i.test(state.orderStatus) ? 'Confirmed' : 'Received'}
        title={
          /CONFIRM|PAID|COMPLETE/i.test(state.orderStatus)
            ? "You're booked."
            : 'We have your booking request.'
        }
        role="status"
        className="p-8"
      >
        <p className="leading-relaxed">
          {state.requiresApproval
            ? 'Your request is with our team. We will confirm shortly.'
            : 'A confirmation is on its way to your inbox.'}
        </p>
        <dl className="mt-6 space-y-2 border-t border-line/60 pt-5">
          <div className="flex justify-between gap-4">
            <dt>Booking reference</dt>
            <dd className="tabular font-medium text-foreground">
              {state.bookingReference}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt>Order reference</dt>
            <dd className="tabular font-medium text-foreground">
              {state.orderReference}
            </dd>
          </div>
          {state.orderStatus && (
            <div className="flex justify-between gap-4">
              <dt>Status</dt>
              <dd className="font-medium text-foreground">
                {state.orderStatus.replace(/_/g, ' ').toLowerCase()}
              </dd>
            </div>
          )}
        </dl>
      </Callout>
    )
  }

  return (
    <form action={action} className="border border-line bg-surface p-8 sm:p-10">
      <input type="hidden" name="selection" value={selection} />
      <input type="hidden" name="attempt" value={key} />

      <h2 className="font-display text-[1.75rem] leading-tight">
        Who&apos;s coming?
      </h2>
      <p className="mt-2 text-sm text-muted">
        We only need the lead guest. You can add the others later.
      </p>

      <div className="mt-8 grid gap-6 sm:grid-cols-2">
        <Field
          label="First name"
          name="firstName"
          defaultValue={typed?.firstName ?? ''}
          required autoComplete="given-name"
        />
        <Field
          label="Last name"
          name="lastName"
          defaultValue={typed?.lastName ?? ''}
          required autoComplete="family-name"
        />
        <Field
          className="sm:col-span-2"
          label="Email"
          placeholder="Where your confirmation goes"
          name="email"
          type="email"
          defaultValue={typed?.email ?? ''}
          required
          autoComplete="email"
        />
        <Field
          className="sm:col-span-2"
          label="Phone"
          placeholder="Optional, but useful if plans change"
          name="phone"
          type="tel"
          defaultValue={typed?.phone ?? ''}
          autoComplete="tel"
        />
        {/*
          The operator's own booking questions for this product, straight
          from Kong (pick up point, weight, dietary needs and so on). Each
          is posted as `cf:<question id>` and sent with the order.
        */}
        {questions.map(q => {
          const name = `cf:${q.id}`
          const before = typed?.answers?.[q.id] ?? []
          const label = q.isRequired ? q.label : `${q.label} (optional)`
          const choices = q.fieldOptions?.options ?? []

          if (q.fieldType === 'checkbox' && choices.length) {
            return (
              <fieldset key={q.id} className="sm:col-span-2">
                <legend className="text-sm font-medium text-foreground/90">
                  {label}
                </legend>
                <div className="mt-2.5 flex flex-wrap gap-x-6 gap-y-2">
                  {choices.map(c => (
                    <label key={c.value} className="flex items-center gap-2 text-base">
                      <input
                        type="checkbox"
                        name={name}
                        value={c.value}
                        defaultChecked={before.includes(c.value)}
                      />
                      {c.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            )
          }

          if (choices.length) {
            return (
              <SelectField
                key={q.id}
                className="sm:col-span-2"
                label={label}
                name={name}
                defaultValue={before[0] ?? ''}
                required={q.isRequired}
              >
                <option value="">Choose one</option>
                {choices.map(c => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </SelectField>
            )
          }

          return (
            <Field
              key={q.id}
              className="sm:col-span-2"
              label={label}
              hint={q.description ?? undefined}
              placeholder={q.placeholder ?? undefined}
              name={name}
              type={
                q.fieldType === 'number'
                  ? 'number'
                  : q.fieldType === 'date'
                    ? 'date'
                    : 'text'
              }
              {...(q.fieldType === 'number'
                ? { min: 0, step: 'any', inputMode: 'decimal' as const }
                : {})}
              defaultValue={before[0] ?? ''}
              required={q.isRequired}
            />
          )
        })}
        <Field
          className="sm:col-span-2"
          label="Discount code (optional)"
          hint="Taken off the price when you continue to payment."
          name="voucherCode"
          defaultValue={typed?.voucherCode ?? ''}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
        <TextareaField
          className="sm:col-span-2"
          label="Anything we should know?"
          placeholder="Dietary needs, a birthday, anything at all"
          name="specialRequests"
          rows={3}
          defaultValue={typed?.specialRequests ?? ''}
        />
      </div>

      {state.status === 'error' && (
        <Callout role="alert" className="mt-5">
          {state.message}
        </Callout>
      )}

      <Button type="submit" size="lg" block disabled={pending} className="mt-8">
        {pending ? 'Taking you to payment…' : 'Continue to payment'}
      </Button>
      <p className="mt-4 text-center text-xs text-muted">
        Next you pay securely by card. You are not charged on this page.
      </p>
    </form>
  )
}
