import { LOCALE } from '@/lib/locale'

/**
 * Cents to something a guest reads, WITH its currency.
 *
 * The currency is not decoration. A booking page that says "from 2,700"
 * and means ringgit, to a reader who assumes dollars, has misquoted the
 * price by a factor of four — so the symbol travels with the number
 * everywhere, and there is no variant of this helper that omits it.
 *
 * The currency is an ARGUMENT, not a constant. It is the operator's, read
 * from Kong at runtime (lib/organization.ts): a value fixed at build time
 * would be whatever the build machine had, and Kong's shared deploy builds
 * with no environment at all. Server code passes `organization.currency`;
 * the booking panel gets it as a prop.
 *
 * `Intl.NumberFormat` also picks the right number of decimal places per
 * currency, which a hardcoded `.toFixed(2)` cannot: JPY has none.
 */
const formats = new Map<string, Intl.NumberFormat>()

function format(currency: string): Intl.NumberFormat {
  let f = formats.get(currency)
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, {
      style: 'currency',
      currency,
      // MYR reads as "RM 250" rather than the code "MYR 250", which is
      // correct but not what anyone in the market reads. Every other
      // currency keeps its full symbol, so USD reads as "US$150" rather
      // than a bare "$" that a guest from Singapore or Australia would take
      // for their own dollar.
      currencyDisplay: currency === 'MYR' ? 'narrowSymbol' : 'symbol',
      // "RM 250", not "RM 250.00". A price with cents keeps them.
      trailingZeroDisplay: 'stripIfInteger',
    })
    formats.set(currency, f)
  }
  return f
}

export const money = (cents: number | null | undefined, currency: string) =>
  cents == null ? null : format(currency).format(cents / 100)
