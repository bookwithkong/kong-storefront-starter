import { LOCALE } from '@/lib/locale'

/**
 * Cents to something a guest reads, WITH its currency.
 *
 * The currency is not decoration. A booking page that says "from 2,700"
 * and means ringgit, to a reader who assumes dollars, has misquoted the
 * price by a factor of four — so the symbol travels with the number
 * everywhere, and there is no variant of this helper that omits it.
 *
 * `Intl.NumberFormat` also picks the right number of decimal places per
 * currency, which a hardcoded `.toFixed(2)` cannot: JPY has none.
 *
 * NEXT_PUBLIC_ so the same helper works in the browser panel and on the
 * server. Kong returns the operator's currency on the organization too —
 * read it from there instead if you sell for more than one operator.
 */
const CURRENCY = process.env.NEXT_PUBLIC_KONG_CURRENCY ?? 'USD'

const currencyFormat = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: CURRENCY,
  // MYR reads as "RM 250" rather than the code "MYR 250", which is
  // correct but not what anyone in the market reads. Every other currency
  // keeps its full symbol, so USD reads as "US$150" rather than a bare "$"
  // that a guest from Singapore or Australia would take for their own
  // dollar.
  currencyDisplay: CURRENCY === 'MYR' ? 'narrowSymbol' : 'symbol',
  // "RM 250", not "RM 250.00". A price with cents keeps them.
  trailingZeroDisplay: 'stripIfInteger',
})

export const money = (cents: number | null | undefined) =>
  cents == null ? null : currencyFormat.format(cents / 100)
