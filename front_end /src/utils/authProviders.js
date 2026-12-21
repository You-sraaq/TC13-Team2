const PROVIDER_AUTH_URLS = {
  Google: import.meta.env.VITE_OAUTH_GOOGLE_URL || "https://accounts.google.com/",
  Facebook: import.meta.env.VITE_OAUTH_FACEBOOK_URL || "https://www.facebook.com/login/",
  Apple: import.meta.env.VITE_OAUTH_APPLE_URL || "https://appleid.apple.com/",
  Microsoft: import.meta.env.VITE_OAUTH_MICROSOFT_URL || "https://login.microsoftonline.com/",
  LINE: import.meta.env.VITE_OAUTH_LINE_URL || "https://access.line.me/",
  Yahoo: import.meta.env.VITE_OAUTH_YAHOO_URL || "https://login.yahoo.com/",
};

export function redirectToProvider(providerId) {
  const url = PROVIDER_AUTH_URLS[providerId];
  if (url) {
    window.location.assign(url);
  }
}
