import type { NextRequest } from 'next/server'
import { kongLive } from '@/lib/kong'
import { setGuestToken } from '@/lib/guest-session'

/**
 * The link in Kong's emails: `/manage/<guestToken>`.
 *
 * Kong's confirmation and reminder emails send the guest to
 * `{site}/manage/{token}` (backend `createBookingManageUrl`). Without this
 * route that path 404s here, and on Kong hosting a 404 hands the guest to
 * Kong's own manage page, in Kong's design, mid-visit.
 *
 * The token moves straight into the httpOnly cookie and the guest is sent
 * on to /manage, so it stays in the address bar for one redirect and never
 * reaches page scripts, the page's own links or a Referer header.
 *
 * It is checked first. A stale or mistyped link must not leave a dead
 * cookie that turns /manage into "your session has expired": it lands on
 * the sign-in form with a note instead.
 *
 * (On a custom domain Kong sends `/_kong/manage/<token>`, which Kong's
 * sites Worker always answers with Kong's own page. That route is not the
 * site's to serve.)
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params
  /*
    Only the path and query are used, and the redirect stays relative.
    Behind a proxy (Render, OpenNext) `request.url` carries the server's
    own address, e.g. http://localhost:10000, and an absolute redirect
    built from it sends the guest there.
  */
  const destination = new URL('/manage', 'http://site.invalid')
  /*
    Kept: Kong's payment callback sends a guest here as
    `/manage/<token>?status=…` when the site declared no return URL, and
    /manage reads `status` to say how the payment went.
  */
  destination.search = request.nextUrl.search
  destination.searchParams.delete('link')

  // A guest token is a JWT: three base64url parts. Anything else is not
  // worth a call to Kong.
  const looksLikeToken =
    token.length < 4096 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)

  const valid =
    looksLikeToken &&
    (await kongLive.guest
      .session(token)
      .order()
      .then(
        () => true,
        () => false
      ))

  if (valid) {
    await setGuestToken(token)
  } else {
    destination.searchParams.set('link', 'expired')
  }

  return new Response(null, {
    status: 303,
    headers: {
      location: destination.pathname + destination.search,
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    },
  })
}
