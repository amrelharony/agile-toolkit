/**
 * Who runs the site, how to get in touch and where that is written, in one
 * place: the sidebar, the privacy page (/privacy) and
 * /.well-known/security.txt all read it, so they can't name different people
 * or addresses. No imports: safe on the server, in the browser and in a route
 * handler.
 */

/** Mirrors `metadataBase` in src/app/layout.tsx. */
const SITE_URL = "https://agile.amrelharony.com";

/** The site's owner, as the sidebar and the site's metadata name the owner. */
export const SITE_OWNER = {
  name: "Amr Elharony",
  url: "https://amrelharony.com",
} as const;

/** Use the portfolio's public identity for the toolkit, book and comic credits. */
export const SITE_PERSON = {
  "@type": "Person",
  "@id": `${SITE_OWNER.url}/#person`,
  name: SITE_OWNER.name,
  url: `${SITE_OWNER.url}/`,
} as const;

export const AGILE_SERIES_URL = `${SITE_OWNER.url}/books#agile-at-work`;
export const AGILE_VOLUME_TWO_URL = `${SITE_OWNER.url}/books#agile-volume-2`;
export const TEAM_EXERCISE_URL = `${SITE_OWNER.url}/books#team-exercise`;
export const ARABIC_PROFILE_URL = `${SITE_OWNER.url}/ar`;
export const COMMUNITY_URL = "https://fintechbilinguals.amrelharony.com/";
export const PODCAST_URL = `${COMMUNITY_URL}#podcast`;
export const SPEAKING_URL = `${SITE_OWNER.url}/speaking#sessions`;
export const BANKING_BOOKS_URL = "https://bilingualexecutive.amrelharony.com/";

/**
 * The one public contact address: privacy questions, removal requests,
 * accessibility problems and security reports all go here. Change it here and
 * the privacy page and security.txt follow.
 */
export const CONTACT_EMAIL = "a.elharony@gmail.com";

/**
 * The page that says who runs the site, how to get in touch and what leaves a
 * visitor's browser. Here, not in lib/site/privacy.ts, because the sidebar,
 * the home page and the forms that link to it are browser code, and that
 * module reads the tool registry and the build's settings.
 */
export const PRIVACY_PATH = "/privacy";
export const PRIVACY_TITLE = "What leaves your browser";

/** RFC 9116 wants an end date; renew it before then. */
const SECURITY_TXT_EXPIRES = "2027-05-23T00:00:00.000Z";

/** /.well-known/security.txt (RFC 9116): where to report a security problem. */
export function securityTxt(): string {
  return [
    `Contact: mailto:${CONTACT_EMAIL}`,
    `Expires: ${SECURITY_TXT_EXPIRES}`,
    "Preferred-Languages: en",
    `Canonical: ${SITE_URL}/.well-known/security.txt`,
    "",
  ].join("\n");
}
