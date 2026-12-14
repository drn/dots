// Finicky v4 config — https://github.com/johnste/finicky/wiki/Configuration-(v4)

// Brave "Google Meet" PWA (~/Applications/Brave Browser Apps.localized/Google Meet.app)
const MEET_APP_ID = "kjgfgldnnfoeklkmfkjfagphfepbbdan";

export default {
  defaultBrowser: "Brave Browser",
  options: {
    logRequests: false,
  },
  handlers: [
    {
      match: (url) => url.host === "meet.google.com",
      // PWAs ignore plain URL args, so launch Brave with the app id + the meeting URL.
      browser: (url) => ({
        name: "Brave Browser",
        profile: "Default",
        args: [
          `--app-id=${MEET_APP_ID}`,
          `--app-launch-url-for-shortcuts-menu-item=${url.toString()}`,
        ],
      }),
    },
  ],
};
