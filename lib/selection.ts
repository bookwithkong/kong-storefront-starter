/**
 * Reading a checkout link's `d`.
 *
 * Two writers produce it, in two encodings, and checkout accepts both:
 *
 * - This site's own booking panel writes the selection as plain JSON,
 *   URL-encoded (`buildCheckoutUrl` in components/booking-panel.tsx).
 * - Kong writes URL-safe base64 of the same JSON, unpadded, in the links
 *   its assistant Nora sends guests on WhatsApp and in chat. Those land on
 *   this page when the site is served at the operator's own address, so a
 *   checkout that read only plain JSON would answer "Nothing to book yet"
 *   to a guest who has already chosen a date and a party size.
 *
 * Kong's version also names the duration `selectedDurationMinutes`; it is
 * read into `durationMinutes` here.
 *
 * Everything in `d` is untrusted: it came from a URL anybody can edit.
 * Nothing in it is a price (checkout quotes Kong for that, and Kong prices
 * the order again when it is created), and a selection for any
 * organization other than this site's is refused rather than sold.
 *
 * The reader never throws. Whatever arrives (truncated base64, a number
 * where a list should be, a date in the past, nobody in the party) the
 * answer is null and the page says "Nothing to book yet", never a 500.
 */

export interface Selection {
  productCode: string
  organizationSlug: string
  optionId: string
  startTimeUtc: string
  endTimeUtc: string
  durationMinutes?: number | null
  pricingSelections: Array<{ pricingTierId: string; quantity: number }>
  addOnSelections?: Array<{ addOnId: string; quantity: number }> | null
}

function parse(d: string): unknown {
  const text = d.trim()
  if (text.startsWith('{')) return JSON.parse(text)
  // URL-safe base64, possibly unpadded. Buffer accepts both alphabets.
  return JSON.parse(Buffer.from(text, 'base64url').toString('utf8'))
}

const isString = (v: unknown): v is string => typeof v === 'string' && v.length > 0

const isCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1000

/** A real instant, written as an ISO date-time ("2026-12-28T00:00:00Z"). */
const isInstant = (v: unknown): v is string =>
  isString(v) &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) &&
  !Number.isNaN(Date.parse(v))

/**
 * How far in the past a departure may be and still be offered.
 *
 * A little slack, not zero: a guest who opened checkout a minute before
 * a walk-up departure should still reach Kong, which knows the real
 * cutoff and says so. Anything older is a stale link.
 */
const PAST_GRACE_MS = 5 * 60 * 1000

/** More rows than any real party; a longer list is not a booking. */
const MAX_ROWS = 50

/**
 * The selection a checkout link carries, or null when it is missing,
 * unreadable, incomplete, or for another organization.
 */
export function readSelection(
  d: string | null | undefined,
  organizationSlug: string,
  now: number = Date.now()
): Selection | null {
  if (!d || d.length > 8000) return null
  try {
    return read(d, organizationSlug, now)
  } catch {
    return null
  }
}

function read(d: string, organizationSlug: string, now: number): Selection | null {
  const raw = parse(d)
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>

  if (
    !isString(r.productCode) ||
    !isString(r.optionId) ||
    !isInstant(r.startTimeUtc) ||
    !isInstant(r.endTimeUtc) ||
    !Array.isArray(r.pricingSelections) ||
    r.pricingSelections.length === 0 ||
    r.pricingSelections.length > MAX_ROWS
  ) {
    return null
  }

  /*
    The organization is never taken from the link. A link that names one
    must name THIS site's; a link that names none is read as this site's.
    Either way the slug below is the site's own, so an edited link cannot
    quote or order under somebody else's business.
  */
  if (r.organizationSlug !== undefined && r.organizationSlug !== organizationSlug) {
    return null
  }

  const start = Date.parse(r.startTimeUtc)
  const end = Date.parse(r.endTimeUtc)
  if (end < start) return null
  if (start < now - PAST_GRACE_MS) return null

  const pricingSelections: Selection['pricingSelections'] = []
  for (const p of r.pricingSelections as unknown[]) {
    const item = p as Record<string, unknown> | null
    if (!item || typeof item !== 'object' || !isString(item.pricingTierId) || !isCount(item.quantity)) {
      return null
    }
    if (item.quantity === 0) continue
    pricingSelections.push({
      pricingTierId: item.pricingTierId,
      quantity: item.quantity,
    })
  }
  // A party of nobody is not a booking.
  if (pricingSelections.length === 0) return null

  const addOnSelections: NonNullable<Selection['addOnSelections']> = []
  if (r.addOnSelections != null) {
    if (!Array.isArray(r.addOnSelections) || r.addOnSelections.length > MAX_ROWS) return null
    for (const a of r.addOnSelections as unknown[]) {
      const item = a as Record<string, unknown> | null
      if (!item || typeof item !== 'object' || !isString(item.addOnId) || !isCount(item.quantity)) {
        return null
      }
      if (item.quantity === 0) continue
      addOnSelections.push({ addOnId: item.addOnId, quantity: item.quantity })
    }
  }

  const duration = r.durationMinutes ?? r.selectedDurationMinutes
  const durationMinutes =
    typeof duration === 'number' && Number.isInteger(duration) && duration > 0 && duration <= 60 * 24 * 366
      ? duration
      : null

  return {
    productCode: r.productCode,
    organizationSlug,
    optionId: r.optionId,
    startTimeUtc: r.startTimeUtc,
    endTimeUtc: r.endTimeUtc,
    durationMinutes,
    pricingSelections,
    addOnSelections,
  }
}
