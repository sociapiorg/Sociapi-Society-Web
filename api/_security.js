const submissionWindows = new Map();
const cooldownWindows = new Map();

export function getSource(request) {
  const forwarded = request.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded) return forwarded.split(",")[0].trim();
  if (typeof request.headers["x-real-ip"] === "string") return request.headers["x-real-ip"];
  return request.socket?.remoteAddress || "unknown";
}

export function checkAbuse(request, scope) {
  const now = Date.now();
  const source = getSource(request);
  const cooldownKey = `${scope}:${source}`;
  const cooldownUntil = cooldownWindows.get(cooldownKey) || 0;
  if (cooldownUntil > now) {
    return { ok: false, error: "Please wait at least 60 seconds before submitting again.", retryAfter: Math.ceil((cooldownUntil - now) / 1000) };
  }

  const windowKey = `${scope}:${source}`;
  let windowState = submissionWindows.get(windowKey);
  if (!windowState || windowState.resetAt <= now) {
    windowState = { count: 0, resetAt: now + 10 * 60 * 1000 };
  }
  if (windowState.count >= 10) {
    submissionWindows.set(windowKey, windowState);
    return { ok: false, error: "Too many submissions from this network. Please try again later.", retryAfter: Math.ceil((windowState.resetAt - now) / 1000) };
  }
  return { ok: true };
}

export function markSubmission(request, scope) {
  const source = getSource(request);
  const cooldownKey = `${scope}:${source}`;
  cooldownWindows.set(cooldownKey, Date.now() + 60 * 1000);

  const now = Date.now();
  const windowKey = `${scope}:${source}`;
  let windowState = submissionWindows.get(windowKey);
  if (!windowState || windowState.resetAt <= now) {
    windowState = { count: 0, resetAt: now + 10 * 60 * 1000 };
  }
  windowState.count += 1;
  submissionWindows.set(windowKey, windowState);
}

function configuredValues(name) {
  return String(process.env[name] || "").split(",").map(value => value.trim()).filter(Boolean);
}

function isApprovedPreviewOrigin(origin) {
  let url;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.pathname !== "/") return false;

  return configuredValues("VERCEL_PREVIEW_DOMAIN_SUFFIXES").some(suffix => {
    const normalizedSuffix = suffix.toLowerCase().replace(/^\./, "");
    if (["vercel.app", "vercel.com"].includes(normalizedSuffix) || normalizedSuffix.includes("://")) return false;
    const hostname = url.hostname.toLowerCase();
    if (normalizedSuffix.startsWith("-")) return hostname.length > normalizedSuffix.length && hostname.endsWith(normalizedSuffix);
    return hostname.endsWith(`.${normalizedSuffix}`);
  });
}

export function allowedRequestOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;

  const allowed = new Set([
    "https://sociapis.vercel.app",
    "http://localhost:5173",
    "http://localhost:4173",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:4173",
    ...configuredValues("ALLOWED_FORM_ORIGINS")
  ]);
  return allowed.has(origin) || isApprovedPreviewOrigin(origin);
}

function requestOriginHostname(request) {
  if (typeof request.headers.origin !== "string") return null;
  try {
    return new URL(request.headers.origin).hostname;
  } catch {
    return null;
  }
}

function isExplicitLocalRequest(request) {
  if (process.env.TURNSTILE_ALLOW_LOCAL_HOSTNAMES !== "true") return false;
  const hostname = requestOriginHostname(request);
  return ["localhost", "127.0.0.1"].includes(hostname);
}

function isApprovedPreviewRequest(request, verificationHostname) {
  if (process.env.TURNSTILE_ALLOW_VERCEL_PREVIEW_HOSTNAMES !== "true") return false;
  const origin = request.headers.origin;
  return typeof origin === "string" && isApprovedPreviewOrigin(origin) && requestOriginHostname(request) === verificationHostname;
}

export async function verifyTurnstile(request, token, action) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return { ok: false, error: "Security verification is not configured." };

  let verification;
  try {
    const verifyRequest = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret,
        response: token,
        remoteip: getSource(request) === "unknown" ? undefined : getSource(request)
      })
    });
    verification = await verifyRequest.json();
  } catch {
    return { ok: false, error: "Could not verify the security challenge. Please try again." };
  }

  if (!verification?.success) {
    return { ok: false, error: "Security verification failed, expired, or was already used. Please try again." };
  }
  const expectedHostname = process.env.TURNSTILE_EXPECTED_HOSTNAME || "sociapis.vercel.app";
  const productionHostnameValid = verification.hostname === expectedHostname;
  const localHostnameValid = isExplicitLocalRequest(request) && ["localhost", "127.0.0.1"].includes(verification.hostname);
  const previewHostnameValid = isApprovedPreviewRequest(request, verification.hostname);
  if (!verification?.hostname || (!productionHostnameValid && !localHostnameValid && !previewHostnameValid)) {
    return { ok: false, error: "Security verification is not valid for this website." };
  }
  if (action && verification.action !== action) {
    return { ok: false, error: "Security verification action is invalid. Please refresh and try again." };
  }
  return { ok: true };
}

export function validPakistanPhone(raw) {
  const digits = String(raw).replace(/\D/g, "").replace(/^92(?=3)/, "0");
  if (!/^03\d{9}$/.test(digits)) return false;
  const subscriber = digits.slice(4);
  if (/(\d)\1{5,}/.test(subscriber)) return false;
  return !["012345", "123456", "234567", "345678", "456789", "987654", "876543", "765432", "654321", "543210"].some(sequence => subscriber.includes(sequence));
}

export function validEmail(raw) {
  const email = String(raw).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
  const [local, domain] = email.split("@");
  if (!local || !domain) return false;
  if (/(test|testing|example|demo|fake|unknown|anonymous|asdf|qwerty)/i.test(local)) return false;
  if (/^(example\.com|example\.org|example\.net|test\.com)$/i.test(domain)) return false;
  if (domain.includes(".example.") || domain.endsWith(".example") || domain.endsWith(".invalid") || domain.endsWith(".localhost")) return false;
  return true;
}
