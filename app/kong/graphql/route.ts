import { STOREFRONT_API_VERSION } from '@bookwithkong/storefront'
import { KONG_ORIGIN } from '@/lib/kong'

/**
 * Same-origin relay for the booking panel's browser reads.
 *
 * The panel asks Kong for availability and prices from the browser. Sent
 * straight to Kong, those calls would need:
 *
 * - their own API origin baked into the bundle at build time, which can
 *   disagree with the server's (availability from one Kong, the order on
 *   another), and
 * - this site's exact origin declared in Kong for CORS. A Kong-hosted site
 *   answers on several (its live address, its preview link, a custom
 *   domain), and an undeclared one fails as a CORS error.
 *
 * Relayed through here, the browser only ever calls its own origin, and
 * Kong sees a server-to-server call with no Origin header, the same as the
 * catalogue reads. The upstream is `KONG_ORIGIN`, the server's own config.
 *
 * Queries only. Orders are created by a server action
 * (app/checkout/actions.ts), and no guest token or cookie is forwarded.
 *
 * One thing it changes: every guest's availability read now reaches Kong
 * from this server's address, so they share the server's rate-limit
 * bucket with the catalogue reads.
 */
const UPSTREAM = `${KONG_ORIGIN}/storefront/${STOREFRONT_API_VERSION}/graphql`
const MAX_BODY = 64 * 1024

const fail = (status: number, message: string) =>
  Response.json(
    { errors: [{ message }] },
    { status, headers: { 'cache-control': 'no-store' } }
  )

/**
 * True when a GraphQL document contains anything but queries.
 *
 * Checking that it STARTS with `mutation` is not enough: a leading comment,
 * or a query followed by a mutation picked with `operationName`, gets past
 * that. So strings and comments are removed first, then any `mutation` or
 * `subscription` keyword anywhere refuses the request. A field literally
 * named "mutation" would be refused too, and none of the reads this panel
 * makes has one.
 */
function hasNonQueryOperation(document: string): boolean {
  const code = document
    .replace(/"""[\s\S]*?"""/g, '""')
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    .replace(/#[^\n\r]*/g, '')
  return /\b(?:mutation|subscription)\b/.test(code)
}

export async function POST(request: Request): Promise<Response> {
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_BODY) return fail(413, 'Request too large.')

  const text = await request.text()
  if (new TextEncoder().encode(text).byteLength > MAX_BODY) {
    return fail(413, 'Request too large.')
  }

  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return fail(400, 'Not JSON.')
  }
  const query =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as { query?: unknown }).query
      : undefined
  if (typeof query !== 'string' || query.trim() === '' || hasNonQueryOperation(query)) {
    return fail(400, 'Only queries are relayed.')
  }

  let upstream: Response
  try {
    upstream = await fetch(UPSTREAM, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: text,
      cache: 'no-store',
    })
  } catch (error) {
    console.error('[kong relay] upstream unreachable', error)
    return fail(502, 'Kong could not be reached.')
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/json',
      'cache-control': 'no-store',
    },
  })
}
