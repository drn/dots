// Finicky v4 config — https://github.com/johnste/finicky/wiki/Configuration-(v4)

const BROWSER = "Brave Browser";

// Brave "Google Meet" PWA (~/Applications/Brave Browser Apps.localized/Google Meet.app)
const MEET_APP_ID = "kjgfgldnnfoeklkmfkjfagphfepbbdan";

// Machine-specific: the Brave profile (display name) the Meet PWA is installed in.
const MEET_PROFILE = "Work";

const isMeetUrl = (url) =>
  url.hostname === "meet.google.com" ||
  (url.hostname === "g.co" && url.pathname.startsWith("/meet/"));

export default {
  defaultBrowser: BROWSER,
  options: {
    logRequests: false,
  },
  rewrite: [
    {
      // Unwrap google.com/url?q=<meet link> redirects (Calendar, Gmail) so the Meet handler sees them.
      match: (url) =>
        url.hostname === "www.google.com" &&
        url.pathname === "/url" &&
        /^https:\/\/meet\.google\.com\//.test(url.searchParams.get("q") ?? ""),
      url: (url) => url.searchParams.get("q"),
    },
  ],
  handlers: [
    {
      match: isMeetUrl,
      // PWAs ignore plain URL args, so launch Brave with the app id + the meeting URL.
      browser: (url) => ({
        name: BROWSER,
        profile: MEET_PROFILE,
        args: [
          `--app-id=${MEET_APP_ID}`,
          `--app-launch-url-for-shortcuts-menu-item=${url.toString()}`,
        ],
      }),
    },
  ],
};
