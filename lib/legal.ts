/**
 * Public details for the privacy policy, the delete-account page and the Play
 * Console listing. Pages are served by Firebase Hosting (`npm run deploy:web`).
 */

/**
 * Minion Labs contact address, shown on /privacy and /delete-account.
 * Use the same address as the Play listing's developer email.
 * If empty, the pages point people to the email on Orbit's Play listing.
 */
export const CONTACT_EMAIL = "minionlabs.apps@gmail.com";

export const PUBLISHER = "Minion Labs";

/** Firebase Hosting default domain for project orbit-7ae96. */
export const SITE_URL = "https://orbit-7ae96.web.app";
export const PRIVACY_URL = `${SITE_URL}/privacy`;
export const DELETE_ACCOUNT_URL = `${SITE_URL}/delete-account`;

/** Shown as "Last updated" on the privacy policy. */
export const POLICY_DATE = "6 December 2026";
