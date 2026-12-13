// The member's own LinkedIn link (Edit profile and Import from LinkedIn).

export const LINKEDIN_HINT = "The LinkedIn link should look like https://www.linkedin.com/in/your-name";
export const LINKEDIN_TAKEN =
  "This LinkedIn profile is already linked to another profile on HTU NEXTSTEP. If it is yours, contact HTU Career Services.";

/**
 * "linkedin.com/in/name", "https://jo.linkedin.com/in/name/?x" ... -> "https://www.linkedin.com/in/name".
 * Empty -> null (no link). Anything else -> false, so only real LinkedIn profile pages can be linked.
 */
export function normalizeLinkedIn(raw: string): string | null | false {
  const v = raw.trim();
  if (!v) return null;
  const m = v.match(/^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([A-Za-z0-9\-_%]{3,100})\/?(?:[?#]\S*)?$/i);
  return m ? `https://www.linkedin.com/in/${m[1]}` : false;
}
