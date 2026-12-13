import type { MetadataRoute } from "next";

/** /robots.txt: search engines may show the public pages (welcome, sign in, join); members' pages need a sign-in anyway. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/$", "/login", "/signup"], disallow: "/" },
  };
}
