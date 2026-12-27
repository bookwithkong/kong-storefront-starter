// How OpenNext packs this site for Kong hosting (`npm run build:kong`).
//
// Prerendered pages are served from the Worker's own static assets, which
// needs no bucket and costs nothing extra. Nothing is revalidated: Kong
// data is fetched per request (see lib/kong.ts), so there is no cache to
// keep fresh.
import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
});
