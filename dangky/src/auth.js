const COOKIE_NAME = "nhn_admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 giờ

const encoder = new TextEncoder();

function toBase64Url(bytes) {
  let binary = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function hmacSha256(secret, data) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return new Uint8Array(sig);
}

async function timingSafeEqualStr(a, b, keySeed) {
  const sigA = await hmacSha256(keySeed, String(a || ""));
  const sigB = await hmacSha256(keySeed, String(b || ""));
  if (sigA.length !== sigB.length) return false;
  let diff = 0;
  for (let i = 0; i < sigA.length; i++) {
    diff |= sigA[i] ^ sigB[i];
  }
  return diff === 0;
}

export function isAuthConfigured(env) {
  return Boolean(
    env.ADMIN_USERNAME &&
    String(env.ADMIN_USERNAME).trim().length > 0 &&
    env.ADMIN_PASSWORD &&
    String(env.ADMIN_PASSWORD).length > 0 &&
    env.SESSION_SECRET &&
    String(env.SESSION_SECRET).length >= 16
  );
}

export async function verifyAdminCredentials(env, username, password) {
  if (!isAuthConfigured(env)) return false;
  const seed = String(env.SESSION_SECRET);
  const userOk = await timingSafeEqualStr(
    String(username || "").trim(),
    String(env.ADMIN_USERNAME).trim(),
    seed + ":user"
  );
  const passOk = await timingSafeEqualStr(
    String(password || ""),
    String(env.ADMIN_PASSWORD),
    seed + ":pass"
  );
  return userOk && passOk;
}

export async function createSessionCookie(env, username, requestUrl) {
  const payload = {
    u: String(username),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
    n: toBase64Url(crypto.getRandomValues(new Uint8Array(12)))
  };
  const payloadB64 = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = await hmacSha256(String(env.SESSION_SECRET), payloadB64);
  const token = `${payloadB64}.${toBase64Url(sig)}`;
  const isHttps = new URL(requestUrl).protocol === "https:";
  const secureFlag = isHttps ? "; Secure" : "";
  return `${COOKIE_NAME}=${token}; HttpOnly${secureFlag}; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearSessionCookie(requestUrl) {
  const isHttps = new URL(requestUrl).protocol === "https:";
  const secureFlag = isHttps ? "; Secure" : "";
  return `${COOKIE_NAME}=; HttpOnly${secureFlag}; SameSite=Strict; Path=/; Max-Age=0`;
}

function parseCookies(cookieHeader) {
  const map = {};
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    map[k] = v;
  }
  return map;
}

export async function getAuthenticatedAdmin(request, env) {
  if (!isAuthConfigured(env)) return null;
  const cookies = parseCookies(request.headers.get("Cookie"));
  const token = cookies[COOKIE_NAME];
  if (!token || !token.includes(".")) return null;
  const [payloadB64, sigB64] = token.split(".");
  if (!payloadB64 || !sigB64) return null;

  try {
    const expectedSig = await hmacSha256(String(env.SESSION_SECRET), payloadB64);
    const actualSig = fromBase64Url(sigB64);
    if (expectedSig.length !== actualSig.length) return null;
    let diff = 0;
    for (let i = 0; i < expectedSig.length; i++) diff |= expectedSig[i] ^ actualSig[i];
    if (diff !== 0) return null;

    const payloadJson = new TextDecoder().decode(fromBase64Url(payloadB64));
    const payload = JSON.parse(payloadJson);
    if (!payload.u || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return { username: payload.u, exp: payload.exp };
  } catch {
    return null;
  }
}
