import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  /*
    Product pages used to live at /book/<code>. They are at /products/<code>
    now, the same address Kong's own links use (emails, and the assistant
    Nora on WhatsApp and in chat), so a guest following one lands on this
    site's page rather than Kong's. Old links keep working; the query
    string (e.g. ?option=) is carried across.
  */
  async redirects() {
    return [
      { source: "/book/:code", destination: "/products/:code", permanent: true },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
