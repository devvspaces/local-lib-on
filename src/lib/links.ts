// Links to the user guide (site/, published with the phone app on GitHub Pages).
export const GUIDE_URL = "https://devvspaces.github.io/local-lib-on/docs/";

/** A page of the user guide, e.g. guide("sync/dropbox") or guide("sync/dropbox#troubleshooting"). */
export const guide = (page = "") => GUIDE_URL + page.replace(/^\//, "");
