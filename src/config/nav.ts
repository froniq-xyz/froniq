export const NAV = [
  { href: "/run", label: "Run a job" },
  { href: "/jobs", label: "Job board" },
  { href: "/report", label: "Reports" },
  { href: "/method", label: "How it works" },
  { href: "/token", label: "Token" },
] as const;

/** Every public route, for the sitemap. */
export const ROUTES = ["/", "/run", "/jobs", "/report", "/method", "/token"] as const;
