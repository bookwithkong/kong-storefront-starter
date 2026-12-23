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

/**
 * The selection a checkout link carries, or null when it is missing,
 * unreadable, incomplete, or for another organization.
 */
export function readSelection(
  d: string | null | undefined,
  organizationSlug: string
): Selection | null {
  if (!d) return null
  let raw: unknown
  try {
    raw = parse(d)
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>

  if (
    !isString(r.productCode) ||
    !isString(r.organizationSlug) ||
    !isString(r.optionId) ||
    !isString(r.startTimeUtc) ||
    !isString(r.endTimeUtc) ||
    !Array.isArray(r.pricingSelections)
  ) {
    return null
  }
  if (r.organizationSlug !== organizationSlug) return null
  if (
    Number.isNaN(Date.parse(r.startTimeUtc)) ||
    Number.isNaN(Date.parse(r.endTimeUtc))
  ) {
    return null
  }

  const pricingSelections: Selection['pricingSelections'] = []
  for (const p of r.pricingSelections as unknown[]) {
    const item = p as Record<string, unknown> | null
    if (!item || !isString(item.pricingTierId) || !isCount(item.quantity)) {
      return null
    }
    pricingSelections.push({
      pricingTierId: item.pricingTierId,
      quantity: item.quantity,
    })
  }

  const addOnSelections: NonNullable<Selection['addOnSelections']> = []
  if (Array.isArray(r.addOnSelections)) {
    for (const a of r.addOnSelections as unknown[]) {
      const item = a as Record<string, unknown> | null
      if (!item || !isString(item.addOnId) || !isCount(item.quantity)) {
        return null
      }
      addOnSelections.push({ addOnId: item.addOnId, quantity: item.quantity })
    }
  }

  const duration = r.durationMinutes ?? r.selectedDurationMinutes
  const durationMinutes =
    typeof duration === 'number' && Number.isFinite(duration) && duration > 0
      ? duration
      : null

  return {
    productCode: r.productCode,
    organizationSlug: r.organizationSlug,
    optionId: r.optionId,
    startTimeUtc: r.startTimeUtc,
    endTimeUtc: r.endTimeUtc,
    durationMinutes,
    pricingSelections,
    addOnSelections,
  }
}
