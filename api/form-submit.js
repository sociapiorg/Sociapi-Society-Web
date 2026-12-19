import { allowedRequestOrigin, checkAbuse, markSubmission, validEmail, validPakistanPhone, verifyTurnstile } from "./_security.js";

const FORM_FIELDS = {
  contact: ["name", "email", "phone", "type", "message", "_subject", "_honey"],
  chapter: ["name", "university", "district", "semester", "email", "whatsapp", "interest", "role", "message", "_subject", "_template", "_captcha", "_honey"],
  partner: ["name", "organization", "email", "type", "message", "_subject", "_honey"]
};
const CONTROL_FIELDS = ["turnstileToken", "formType"];
const FIXED_SUBJECTS = {
  contact: "Contact inquiry from Sociapi website",
  chapter: "New Chapter / Ambassador application",
  partner: "Partnership inquiry from Sociapi website"
};

export default async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ error: "Method not allowed." });
  }

  const body = request.body && typeof request.body === "object" ? request.body : {};
  if (!allowedRequestOrigin(request)) {
    return response.status(403).json({ error: "Submissions from this website origin are not allowed." });
  }

  const token = String(body.turnstileToken || "").trim();
  if (!token) return response.status(400).json({ error: "Security verification is required." });
  if (String(body._honey || "").trim()) return response.status(400).json({ error: "Spam detected." });

  const abuse = checkAbuse(request, "form");
  if (!abuse.ok) return response.status(abuse.retryAfter ? 429 : 400).json({ error: abuse.error });

  const verification = await verifyTurnstile(request, token, "sociapi-form");
  if (!verification.ok) return response.status(400).json({ error: verification.error });

  const formType = String(body.formType || "");
  if (!["contact", "chapter", "partner"].includes(formType)) {
    return response.status(400).json({ error: "Invalid form type." });
  }

  const unexpectedFields = Object.keys(body).filter(field => !CONTROL_FIELDS.includes(field) && !FORM_FIELDS[formType].includes(field));
  if (unexpectedFields.length) {
    return response.status(400).json({ error: "Submission contains unexpected fields." });
  }

  const name = String(body.name || "").trim().replace(/\s+/g, " ");
  const email = String(body.email || "").trim().toLowerCase();
  const message = String(body.message || "").trim();
  const phone = String(body.phone || body.whatsapp || "").trim();

  if (name.length < 4 || name.split(/\s+/).length < 2 || /(test|testing|fake|unknown|anonymous|asdf|qwerty)/i.test(name)) {
    return response.status(400).json({ error: "Enter a real first and last name." });
  }
  if (!validEmail(email)) {
    return response.status(400).json({ error: "Enter a real email address. Test and example addresses are not accepted." });
  }

  if (formType === "contact") {
    if (!phone || !validPakistanPhone(phone)) {
      return response.status(400).json({ error: "Enter a valid Pakistani mobile number, such as 03XX XXXXXXX." });
    }
    if (message.length < 15) return response.status(400).json({ error: "Please write a message of at least 15 characters." });
  }

  if (formType === "chapter") {
    const university = String(body.university || "").trim();
    const district = String(body.district || "").trim();
    const semester = String(body.semester || "").trim();
    if (university.length < 5 || /(test|testing|fake|unknown|anonymous|asdf|qwerty)/i.test(university)) {
      return response.status(400).json({ error: "Enter the university's complete official name." });
    }
    if (district.length < 3 || /(test|testing|fake|unknown|anonymous|asdf|qwerty)/i.test(district)) {
      return response.status(400).json({ error: "Enter a real district or city." });
    }
    if (!semester) return response.status(400).json({ error: "Select a semester." });
    if (!phone || !validPakistanPhone(phone)) {
      return response.status(400).json({ error: "Enter a valid Pakistani WhatsApp number, such as 03XX XXXXXXX." });
    }
    if (message.length < 20) return response.status(400).json({ error: "Explain your interest in at least 20 characters." });
  }

  if (formType === "partner") {
    if (String(body.organization || "").trim().length < 2) return response.status(400).json({ error: "Enter a valid organization name." });
    if (message.length < 15) return response.status(400).json({ error: "Describe the proposed collaboration in at least 15 characters." });
  }

  if (message && message.split(/\s+/).length > 300) {
    return response.status(400).json({ error: "Please keep the message within 300 words." });
  }

  const forwarding = {};
  for (const field of FORM_FIELDS[formType]) {
    if (field === "_subject") {
      forwarding[field] = FIXED_SUBJECTS[formType];
    } else if (field === "_template" && formType === "chapter") {
      forwarding[field] = "table";
    } else if (field === "_captcha" && formType === "chapter") {
      forwarding[field] = "false";
    } else if (Object.prototype.hasOwnProperty.call(body, field) && field !== "_honey") {
      forwarding[field] = body[field];
    }
  }

  try {
    const formSubmit = await fetch("https://formsubmit.co/ajax/sociapisociety@gmail.com", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(forwarding)
    });
    if (!formSubmit.ok) return response.status(502).json({ error: "The form service could not accept this submission." });
    markSubmission(request, "form");
  } catch {
    return response.status(502).json({ error: "The form service could not accept this submission." });
  }

  return response.status(200).json({ success: true });
}
