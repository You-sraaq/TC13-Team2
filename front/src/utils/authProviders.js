const OAUTH_STATE_KEY = "doxa_oauth_state";
const AUTH_PROFILE_KEY = "doxa_auth_profile";

function randomToken(bytes = 16) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

function getProviderConfig(providerId) {
  const origin = window.location.origin;
  switch (providerId) {
    case "Google":
      return {
        clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID,
        envKey: "VITE_GOOGLE_CLIENT_ID",
        authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
        redirectUri: `${origin}/auth/callback/google`,
        params: {
          response_type: "token",
          scope: "openid email profile",
          prompt: "select_account",
        },
      };
    case "Facebook":
      return {
        clientId: import.meta.env.VITE_FACEBOOK_APP_ID,
        envKey: "VITE_FACEBOOK_APP_ID",
        authUrl: "https://www.facebook.com/v19.0/dialog/oauth",
        redirectUri: `${origin}/auth/callback/facebook`,
        params: {
          response_type: "token",
          scope: "email,public_profile",
        },
      };
    case "Apple":
      return {
        clientId: import.meta.env.VITE_APPLE_CLIENT_ID,
        envKey: "VITE_APPLE_CLIENT_ID",
        authUrl: "https://appleid.apple.com/auth/authorize",
        redirectUri: `${origin}/auth/callback/apple`,
        params: {
          response_type: "id_token",
          response_mode: "fragment",
          scope: "name email",
          nonce: randomToken(16),
        },
      };
    default:
      return null;
  }
}

export function startOAuthFlow(providerId) {
  const config = getProviderConfig(providerId);
  if (!config) {
    return { error: `Unsupported authentication provider: ${providerId}.` };
  }
  if (!config.clientId) {
    return {
      error: `${providerId} sign-in is not configured. Set ${config.envKey} in your environment.`,
    };
  }

  const state = randomToken(16);
  sessionStorage.setItem(
    OAUTH_STATE_KEY,
    JSON.stringify({ state, provider: providerId })
  );

  const query = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    state,
    ...config.params,
  });

  window.location.assign(`${config.authUrl}?${query.toString()}`);
  return { redirected: true };
}

function decodeJwtPayload(token) {
  const part = token.split(".")[1];
  if (!part) return null;
  const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const json = decodeURIComponent(
    atob(base64)
      .split("")
      .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
      .join("")
  );
  return JSON.parse(json);
}

async function fetchProviderProfile(provider, params) {
  if (provider === "Google") {
    const token = params.get("access_token");
    if (!token) throw new Error("Missing Google access token.");
    const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error("Failed to load Google profile.");
    const data = await res.json();
    return {
      provider: "Google",
      id: data.sub,
      name: data.name || "",
      email: data.email || "",
      picture: data.picture || "",
    };
  }

  if (provider === "Facebook") {
    const token = params.get("access_token");
    if (!token) throw new Error("Missing Facebook access token.");
    const res = await fetch(
      `https://graph.facebook.com/me?fields=id,name,email,picture.type(large)&access_token=${encodeURIComponent(token)}`
    );
    if (!res.ok) throw new Error("Failed to load Facebook profile.");
    const data = await res.json();
    return {
      provider: "Facebook",
      id: data.id,
      name: data.name || "",
      email: data.email || "",
      picture: data.picture?.data?.url || "",
    };
  }

  if (provider === "Apple") {
    const idToken = params.get("id_token");
    if (!idToken) throw new Error("Missing Apple identity token.");
    const claims = decodeJwtPayload(idToken);
    if (!claims) throw new Error("Invalid Apple identity token.");
    return {
      provider: "Apple",
      id: claims.sub,
      name: "",
      email: claims.email || "",
      picture: "",
    };
  }

  throw new Error(`Unsupported provider callback: ${provider}`);
}

export async function handleOAuthCallback() {
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const searchParams = new URLSearchParams(window.location.search);
  const error = hashParams.get("error") || searchParams.get("error");
  const errorDesc =
    hashParams.get("error_description") || searchParams.get("error_description");

  if (error) {
    sessionStorage.removeItem(OAUTH_STATE_KEY);
    if (error === "access_denied" || error === "user_cancelled_authorize") {
      return { error: "Sign-in was cancelled." };
    }
    return { error: errorDesc || `Authentication failed (${error}).` };
  }

  const returnedState = hashParams.get("state") || searchParams.get("state");
  const savedRaw = sessionStorage.getItem(OAUTH_STATE_KEY);
  sessionStorage.removeItem(OAUTH_STATE_KEY);

  if (!savedRaw) {
    return { error: "Authentication session expired. Please try again." };
  }

  const saved = JSON.parse(savedRaw);
  if (!returnedState || returnedState !== saved.state) {
    return { error: "Invalid OAuth state. Please try signing in again." };
  }

  const profile = await fetchProviderProfile(saved.provider, hashParams);
  const stored = { ...profile, authenticatedAt: new Date().toISOString() };
  localStorage.setItem(AUTH_PROFILE_KEY, JSON.stringify(stored));
  return { profile: stored };
}
