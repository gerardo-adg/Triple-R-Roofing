/**
 * Where a lead came from, in one plain line ("Meta ad - Repair Campaign /
 * Video 2" or "Website (not from an ad)"), so the Netlify notification
 * says it outright instead of leaving it to raw utm_ / fbclid fields.
 *
 * Every page remembers an ad click (rememberAdTouch, from BaseLayout) for
 * 30 days, so a visitor who taps an ad, browses, and later fills out the
 * Contact form is still credited to the ad. A newer ad click replaces an
 * older one.
 */

export const TRACKING_PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "fbclid",
] as const;

type AdTouch = Partial<Record<(typeof TRACKING_PARAMS)[number], string>>;

const STORAGE_KEY = "tr_ad_touch";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** The ad parameters on the current URL, if it came from an ad or tagged link. */
function touchFromUrl(): AdTouch | null {
  const params = new URLSearchParams(window.location.search);
  if (!params.get("utm_source") && !params.get("fbclid")) return null;
  const touch: AdTouch = {};
  for (const key of TRACKING_PARAMS) {
    const value = params.get(key);
    if (value) touch[key] = value;
  }
  return touch;
}

/** Runs on every page: save an ad click so later pages can credit it. */
export function rememberAdTouch() {
  const touch = touchFromUrl();
  if (!touch) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...touch, saved_at: Date.now() }));
  } catch {
    // Storage blocked - only the landing page itself will know about the ad.
  }
}

/** This visit's ad click: from the URL, else the one saved in the last 30 days. */
export function getAdTouch(): AdTouch {
  const fromUrl = touchFromUrl();
  if (fromUrl) return fromUrl;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (saved && Date.now() - Number(saved.saved_at) < MAX_AGE_MS) {
      const touch: AdTouch = {};
      for (const key of TRACKING_PARAMS) {
        if (typeof saved[key] === "string" && saved[key]) touch[key] = saved[key];
      }
      return touch;
    }
  } catch {
    // Storage blocked or unreadable - treat as no ad click.
  }
  return {};
}

export function leadSourceLabel(touch: AdTouch): string {
  const source = (touch.utm_source ?? "").toLowerCase();
  const names = [touch.utm_campaign, touch.utm_content].filter(Boolean).join(" / ");
  // Meta adds fbclid to every ad click on its own; utm_source is whatever
  // the ad's URL parameters say (facebook, fb, ig, instagram, meta...).
  const isMeta = Boolean(touch.fbclid) || /^(facebook|fb|instagram|ig|meta)/.test(source);
  if (isMeta) return names ? `Meta ad - ${names}` : "Meta ad";
  if (source) return `Tagged link (${touch.utm_source})${names ? ` - ${names}` : ""}`;
  return "Website (not from an ad)";
}

/**
 * Fill a form's `lead_source` field, plus any empty utm_ / fbclid fields
 * it has, from this visit's ad click.
 */
export function fillLeadSource(form: HTMLFormElement) {
  const touch = getAdTouch();
  const set = (name: string, value: string) => {
    const input = form.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    if (input) input.value = value;
  };
  set("lead_source", leadSourceLabel(touch));
  for (const key of TRACKING_PARAMS) {
    const input = form.querySelector<HTMLInputElement>(`input[name="${key}"]`);
    if (input && !input.value && touch[key]) input.value = touch[key]!;
  }
}
