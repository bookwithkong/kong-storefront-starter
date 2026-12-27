import { DEFAULTS } from '@/lib/config'

/**
 * The one locale every date, time and price on the site is formatted in,
 * on the server and in the browser alike.
 *
 * With `undefined` each side picks its own: the server prints in its
 * host's locale, the browser in the guest's, and the page flickers as it
 * hydrates — a price that reads "RM 250.00" in the HTML and "RM 250" a
 * moment later, or a booking panel in 24-hour time beside a checkout in
 * 12-hour. Fixing one locale makes the two agree.
 *
 * Set NEXT_PUBLIC_SITE_LOCALE to the language your guests read (a BCP 47
 * tag such as `en-GB`, `en-US`, `ms-MY`). It decides word order and
 * month names, not the timezone: times are always shown in the
 * operator's own zone, from Kong.
 */
export const LOCALE = process.env.NEXT_PUBLIC_SITE_LOCALE || DEFAULTS.locale
