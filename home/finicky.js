// Finicky v4 config — https://github.com/johnste/finicky/wiki/Configuration-(v4)

const BROWSER = "Brave Browser";

// Brave "Google Meet" PWA (~/Applications/Brave Browser Apps.localized/Google Meet.app)
const MEET_APP_ID = "kjgfgldnnfoeklkmfkjfagphfepbbdan";

// Machine-specific: Brave profile display names. The work profile also hosts the Meet PWA.
const PROFILES = { work: "Work", personal: "Personal" };

const isMeetUrl = (url) =>
  url.hostname === "meet.google.com" ||
  (url.hostname === "g.co" && url.pathname.startsWith("/meet/"));

const isGithubUrl = (url) =>
  url.hostname === "github.com" || url.hostname.endsWith(".github.com");

export default {
  defaultBrowser: BROWSER,
  options: {
    logRequests: false,
  },
  rewrite: [
    {
      // Unwrap google.com/url?q=<meet or github link> redirects (Calendar, Gmail) so the handlers see them.
      match: (url) =>
        url.hostname === "www.google.com" &&
        url.pathname === "/url" &&
        /^https:\/\/(meet\.google\.com|github\.com)\//.test(url.searchParams.get("q") ?? ""),
      url: (url) => url.searchParams.get("q"),
    },
  ],
  handlers: [
    {
      match: isMeetUrl,
      // PWAs ignore plain URL args, so launch Brave with the app id + the meeting URL.
      browser: (url) => ({
        name: BROWSER,
        profile: PROFILES.work,
        args: [
          `--app-id=${MEET_APP_ID}`,
          `--app-launch-url-for-shortcuts-menu-item=${url.toString()}`,
        ],
      }),
    },
    {
      match: isGithubUrl,
      browser: { name: BROWSER, profile: PROFILES.work },
    },
  ],
};
