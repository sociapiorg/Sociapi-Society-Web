export default async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ error: "Method not allowed." });
  }

  const body = request.body && typeof request.body === "object" ? request.body : {};
  const token = String(body.turnstileToken || "").trim();

  if (!token) return response.status(400).json({ error: "Security verification is required." });
  if (String(body._honey || "").trim()) return response.status(400).json({ error: "Spam detected." });

  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return response.status(500).json({ error: "Server verification is not configured." });

  let verification;
  try {
    const verifyRequest = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, response: token, remoteip: request.headers["x-forwarded-for"]?.split(",")[0]?.trim() || undefined })
    });
    verification = await verifyRequest.json();
  } catch {
    return response.status(502).json({ error: "Could not verify security challenge." });
  }

  if (!verification?.success) {
    return response.status(400).json({ error: "Security verification failed, expired, or was already used. Please try again." });
  }

  const formType = String(body.formType || "");
  if (!["contact", "chapter", "partner"].includes(formType)) {
    return response.status(400).json({ error: "Unknown form type." });
  }
  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || body.whatsapp || "").trim();
  const message = String(body.message || "").trim();

  if (name.length < 2) {
    return response.status(400).json({ error: "A name is required." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return response.status(400).json({ error: "A valid email address is required." });
  }
  if (["contact", "chapter"].includes(formType) && !phone) {
    return response.status(400).json({ error: "A Pakistani mobile number is required." });
  }
  if (phone && !validPakistanPhone(phone)) {
    return response.status(400).json({ error: "A valid Pakistani mobile number is required." });
  }
  if (formType === "chapter") {
    if (String(body.university || "").trim().length < 5) return response.status(400).json({ error: "A university name is required." });
    if (String(body.district || "").trim().length < 3) return response.status(400).json({ error: "A district or city is required." });
    if (!String(body.semester || "").trim()) return response.status(400).json({ error: "A semester selection is required." });
  }
  if (formType === "contact" && message.length < 15) {
    return response.status(400).json({ error: "A message of at least 15 characters is required." });
  }
  if (formType === "chapter" && message.length < 20) {
    return response.status(400).json({ error: "An application message of at least 20 characters is required." });
  }
  if (formType === "partner") {
    if (String(body.organization || "").trim().length < 2) return response.status(400).json({ error: "A valid organization name is required." });
    if (message.length < 15) return response.status(400).json({ error: "Describe the proposed collaboration in at least 15 characters." });
  }
  if (message.length > 5000 || (message && message.split(/\s+/).length > 300)) {
    return response.status(400).json({ error: "Please keep the message within 300 words." });
  }

  const forwarding = { ...body };
  delete forwarding.turnstileToken;
  delete forwarding.formType;

  try {
    const formSubmit = await fetch("https://formsubmit.co/ajax/sociapisociety@gmail.com", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(forwarding)
    });
    if (!formSubmit.ok) return response.status(502).json({ error: "The form service could not accept this submission." });
  } catch {
    return response.status(502).json({ error: "The form service could not accept this submission." });
  }

  return response.status(200).json({ success: true });
}

function validPakistanPhone(raw) {
  const digits = String(raw).replace(/\D/g, "").replace(/^92(?=3)/, "0");
  if (!/^03\d{9}$/.test(digits)) return false;
  const subscriber = digits.slice(4);
  if (/^(\d)\1{5,}$/.test(subscriber)) return false;
  const sequences = ["012345", "123456", "234567", "345678", "456789", "987654", "876543", "765432", "654321", "543210"];
  return !sequences.some((sequence) => subscriber.includes(sequence));
}