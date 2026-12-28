import Link from 'next/link'
import {
  CHECKOUT_SUMMARY_QUERY,
  kong,
  kongLive,
  money,
  type CheckoutSummary,
} from '@/lib/kong'
import { SiteFooter, SiteHeader } from '@/components/site-chrome'
import { ButtonLink } from '@/components/ui/button'
import { CheckoutForm } from './checkout-form'
import { LOCALE } from '@/lib/locale'
import { readSelection } from '@/lib/selection'
import { isListed } from '@/lib/site'
import { getOrganization } from '@/lib/organization'

/*
 * The guest's selection arrives in the query string as `d`: from this
 * site's booking panel, or from a link Kong sent (see lib/selection.ts).
 *
 * Treat it as untrusted. It came from a URL the guest can edit, so the
 * price below is QUOTED FROM KONG rather than read from the link, and the
 * order is priced again by Kong when it is created. A total carried in a
 * query string is a number anybody can type.
 */

export const metadata = { title: 'Checkout' }
export const instant = false

/*
  In the OPERATOR's timezone, which comes from Kong per request
  (lib/organization.ts), so these are built per render rather than once
  at module scope with whatever the build machine knew.
*/
const departureFormats = (timeZone: string) => ({
  when: new Intl.DateTimeFormat(LOCALE, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }),
  time: new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', minute: '2-digit', timeZone }),
})

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ d?: string }>
}) {
  const { d } = await searchParams

  const selection = readSelection(d, kong.organizationSlug)

  if (!selection) return <NothingToBook />

  /*
   * Both reads in parallel. The summary is catalogue data and comes from
   * the cached client; the quote is a live price and must not be cached —
   * it depends on the party, the date and whatever rules the operator has
   * running today.
   */
  const [summaryResult, quote, organization] = await Promise.all([
    kong
      .request<{ publicProductDetails: CheckoutSummary | null }>(
        CHECKOUT_SUMMARY_QUERY,
        {
          organizationSlug: kong.organizationSlug,
          productCode: selection.productCode,
        }
      )
      .catch(() => null),
    kongLive
      .quote({
        productCode: selection.productCode,
        organizationSlug: kongLive.organizationSlug,
        optionId: selection.optionId,
        startDateTime: selection.startTimeUtc,
        endDateTime: selection.endTimeUtc,
        pricingItems: selection.pricingSelections ?? [],
        ...(selection.addOnSelections?.length
          ? { addOns: selection.addOnSelections }
          : {}),
        ...(selection.durationMinutes != null
          ? { durationMinutes: selection.durationMinutes }
          : {}),
      })
      // A quote that fails must not block the booking — Kong prices the
      // order again on creation, which is the number that actually binds.
      .catch(() => null),
    getOrganization(),
  ])
  const { when: WHEN, time: TIME } = departureFormats(organization.timezone)

  const product = summaryResult?.publicProductDetails ?? null
  const option = product?.options.find(o => o.id === selection.optionId)
  /*
    Kong answered, and this site does not sell that product or option: an
    edited link, or a product that has since been unpublished or hidden.
    (A summary that FAILED to load is different: the form still works,
    and Kong checks everything again when the order is placed.)
  */
  if (
    summaryResult &&
    (!product || !option || !isListed(selection.productCode))
  ) {
    return <NothingToBook />
  }
  const productName = product?.name ?? selection.productCode
  const optionName = option?.optionName
  // The operator's own booking questions, in the operator's order. Only
  // the ones asked once per booking: questions asked per guest are not
  // handled by this form yet.
  const questions = [...(option?.customFields ?? [])]
    .filter(q => !q.scope || q.scope === 'PER_BOOKING')
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
  const when = new Date(selection.startTimeUtc)
  const until = new Date(selection.endTimeUtc)
  /*
    A stay or a long rental ends on another day, so it gets both ends in
    full. A tour or a few hours' rental is one day: its date, then from
    and to times.
  */
  const sameDay = WHEN.format(when) === WHEN.format(until)
  const guests = (selection.pricingSelections ?? []).reduce(
    (sum, p) => sum + p.quantity,
    0
  )

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-6 py-14 lg:py-20">
        <Link
          href={`/products/${selection.productCode}`}
          className="eyebrow text-muted transition-colors hover:text-accent"
        >
          &larr; Back to the tour
        </Link>
        <h1 className="mt-5 max-w-xl font-display text-[clamp(2.25rem,5vw,3.5rem)] leading-[1.05] tracking-tight text-balance">
          Almost booked
        </h1>
        <p className="mt-4 max-w-md text-[0.9375rem] leading-relaxed text-muted">
          Tell us who is coming, and we will send your confirmation by
          email.
        </p>

        <div className="mt-14 grid gap-10 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start lg:gap-16">
          <CheckoutForm
            // A new key per visit to this page: see app/checkout/actions.ts.
            attemptKey={crypto.randomUUID()}
            // Re-encoded as plain JSON, whichever form the link used, so
            // the action reads one format.
            selection={JSON.stringify(selection)}
            productName={productName}
            questions={questions}
          />

          {/*
            The ticket.

            Photograph first, on purpose: a guest about to pay should see
            what they are buying. Everything below it is the same
            information the form will submit, so there is no moment where
            the two could disagree.
          */}
          <aside className="lg:sticky lg:top-8">
            <div className="overflow-hidden border border-line bg-surface">
              {product?.heroImageUrl && (
                <img
                  src={product.heroImageUrl}
                  alt=""
                  className="aspect-[16/10] w-full object-cover"
                />
              )}

              <div className="p-7">
                <p className="eyebrow text-accent">Your booking</p>
                <h2 className="mt-3 font-display text-2xl leading-tight text-balance">
                  {productName}
                </h2>
                {optionName && optionName !== 'Default' && (
                  <p className="mt-1 text-sm text-muted">{optionName}</p>
                )}

                <div className="mt-6 border-t border-line pt-6">
                  <p className="eyebrow text-muted">When</p>
                  {sameDay ? (
                    <>
                      <p className="tabular mt-2 font-display text-xl leading-tight">
                        {WHEN.format(when)}
                      </p>
                      <p className="tabular mt-1 text-sm text-muted">
                        {TIME.format(when)}–{TIME.format(until)} · {guests}{' '}
                        {guests === 1 ? 'guest' : 'guests'}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="tabular mt-2 font-display text-xl leading-tight">
                        {WHEN.format(when)}, {TIME.format(when)}
                      </p>
                      <p className="tabular mt-1 font-display text-xl leading-tight">
                        to {WHEN.format(until)}, {TIME.format(until)}
                      </p>
                      <p className="tabular mt-1 text-sm text-muted">
                        {guests} {guests === 1 ? 'guest' : 'guests'}
                      </p>
                    </>
                  )}
                </div>

                {/*
                  Kong's own rows, in Kong's own order, never re-added
                  here. This is a quote for exactly the selection the
                  form will submit — not a figure carried in the URL,
                  which the guest could have edited.
                */}
                {quote && (
                  <dl className="mt-6 space-y-2 border-t border-line pt-6 text-sm">
                    {quote.priceBreakdown.map((row, i) => (
                      <div
                        key={i}
                        className={`flex justify-between gap-4 ${
                          row.kind === 'TOTAL'
                            ? 'border-t border-line pt-3 text-base'
                            : ''
                        }`}
                      >
                        <dt
                          className={
                            row.kind === 'TOTAL'
                              ? 'font-medium'
                              : 'text-muted'
                          }
                        >
                          {row.label ?? row.kind}
                        </dt>
                        <dd
                          className={`tabular ${
                            row.kind === 'TOTAL'
                              ? 'font-display text-xl'
                              : 'text-muted'
                          }`}
                        >
                          {money(Number(row.amountCents), organization.currency)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}

                <p className="mt-6 text-xs leading-relaxed text-muted">
                  You pay on the next step, by card, on a secure payment page.
                  Your booking is confirmed once the payment goes through.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}

/** The page for a link with nothing this site can sell in it. */
function NothingToBook() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-6 py-24 text-center">
        <h1 className="font-display text-3xl">Nothing to book yet</h1>
        <p className="mt-3 text-sm text-muted">
          Pick a tour and a time, and we will bring you back here.
        </p>
        <ButtonLink href="/" size="lg" className="mt-8">
          See the tours
        </ButtonLink>
      </main>
      <SiteFooter />
    </>
  )
}
