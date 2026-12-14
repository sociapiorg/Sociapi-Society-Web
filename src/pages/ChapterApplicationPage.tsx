import { useState, type FormEvent } from "react";
import { Container, PageHero } from "../components/ui";
import TurnstileWidget from "../components/TurnstileWidget";

type Errors = Partial<Record<"name" | "university" | "district" | "semester" | "email" | "whatsapp" | "message" | "form", string>>;

const count = (value: string) => value.trim() ? value.trim().split(/\s+/).length : 0;

function phoneOK(raw: string) {
  const digits = raw.replace(/\D/g, "").replace(/^92(?=3)/, "0");
  if (!/^03\d{9}$/.test(digits)) return false;
  const subscriber = digits.slice(4);
  return !/(\d)\1{5,}/.test(subscriber) && !["012345", "123456", "234567", "345678", "456789", "987654", "876543", "765432", "654321", "543210"].some(sequence => subscriber.includes(sequence));
}

function validate(data: FormData): Errors {
  const errors: Errors = {};
  const name = String(data.get("name") || "").trim();
  const university = String(data.get("university") || "").trim();
  const district = String(data.get("district") || "").trim();
  const semester = String(data.get("semester") || "");
  const email = String(data.get("email") || "").trim().toLowerCase();
  const whatsapp = String(data.get("whatsapp") || "");
  const message = String(data.get("message") || "").trim();

  if (name.length < 2) errors.name = "Enter your name.";
  if (university.length < 5) errors.university = "Enter your university's complete official name.";
  if (district.length < 3) errors.district = "Enter your district or city.";
  if (!semester) errors.semester = "Select your current semester.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid email address.";
  if (!phoneOK(whatsapp)) errors.whatsapp = "Enter an active Pakistani WhatsApp number, such as 03XX XXXXXXX.";
  if (message.length < 20) errors.message = "Explain your interest in at least 20 characters.";
  else if (count(message) > 300) errors.message = "Keep your answer within 300 words.";

  return errors;
}

export default function ChapterApplicationPage() {
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<"idle" | "sending" | "success">("idle");
  const [wordCount, setWordCount] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);

    if (String(data.get("_honey") || "")) return;

    const nextErrors = validate(data);
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }

    const signature = [data.get("email"), data.get("whatsapp"), data.get("university"), data.get("message")].join("|").toLowerCase();
    const elapsed = Date.now() - Number(localStorage.getItem("sociapi-chapter-time") || 0);
    if (elapsed < 60000 || (signature === localStorage.getItem("sociapi-chapter-signature") && elapsed < 86400000)) {
      setErrors({ form: "An application was recently submitted from this browser. Please do not submit duplicate applications." });
      return;
    }

    if (!turnstileToken) {
      setErrors({ form: "Please complete the security verification before submitting." });
      return;
    }

    setErrors({});
    setStatus("sending");

    try {
      const payload = Object.fromEntries(data.entries());
      const response = await fetch("/api/secure-form-submission", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ ...payload, formType: "chapter", turnstileToken })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Submission failed");

      localStorage.setItem("sociapi-chapter-signature", signature);
      localStorage.setItem("sociapi-chapter-time", String(Date.now()));
      form.reset();
      setWordCount(0);
      setTurnstileToken("");
      setStatus("success");
    } catch (error) {
      setStatus("idle");
      setTurnstileToken("");
      setTurnstileReset(reset => reset + 1);
      setErrors({ form: error instanceof Error ? error.message : "We could not submit your application. Try again or email sociapisociety@gmail.com." });
    }
  }

  return <>
    <PageHero eyebrow="Campus network" title="Start a Sociapi chapter." text="Apply with real information. The national team reviews every application before contacting candidates." />
    <section className="chapter-application">
      <Container>
        {status === "success" ? <div className="contact-thanks" role="status">
          <span>✓</span>
          <h2>Application submitted.</h2>
          <p>Thank you. The Sociapi team will review your information and contact you if your application moves forward.</p>
        </div> : <form className="contact-form" onSubmit={submit} noValidate>
          <input type="hidden" name="_subject" value="New Chapter / Ambassador application" />
          <input type="hidden" name="_template" value="table" />
          <input type="hidden" name="_captcha" value="true" />
          <label className="form-honey" aria-hidden="true">Leave empty<input name="_honey" tabIndex={-1} autoComplete="off" /></label>
          <Field label="Full name" name="name" error={errors.name} />
          <Field label="University" name="university" error={errors.university} />
          <Field label="District / City" name="district" error={errors.district} />
          <label>Semester
            <select required name="semester" defaultValue="">
              <option value="" disabled>Select semester</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map(value => <option key={value}>{value}</option>)}
              <option>Graduate</option>
            </select>
            {errors.semester && <small className="field-error">{errors.semester}</small>}
          </label>
          <Field label="Email address" name="email" type="email" error={errors.email} placeholder="name@example.com" />
          <Field label="WhatsApp number" name="whatsapp" type="tel" error={errors.whatsapp} placeholder="03XX XXXXXXX" />
          <label>Application type
            <select name="interest"><option>Start a Chapter</option><option>Campus Ambassador</option></select>
          </label>
          <label>Preferred role
            <select name="role"><option>Chapter President</option><option>Campus Ambassador</option><option>Core Team Member</option></select>
          </label>
          <label className="full">Why do you want to build Sociapi at your university?
            <textarea required name="message" minLength={20} aria-invalid={!!errors.message || wordCount > 300} onChange={event => setWordCount(count(event.target.value))} />
            <span className={`word-counter${wordCount > 300 ? " over-limit" : ""}`} aria-live="polite">{wordCount} / 300 words</span>
            {errors.message && <small className="field-error">{errors.message}</small>}
          </label>
          <div className="full"><TurnstileWidget resetKey={turnstileReset} onVerify={setTurnstileToken} onExpire={() => setTurnstileToken("")} onError={() => setTurnstileToken("")} /></div>
          <button className="button" disabled={status === "sending" || !turnstileToken}>{status === "sending" ? "Submitting…" : "Submit application"}</button>
          {errors.form && <p className="form-error" role="alert">{errors.form}</p>}
        </form>}
      </Container>
    </section>
  </>;
}

function Field({ label, name, type = "text", error, placeholder }: { label: string; name: string; type?: string; error?: string; placeholder?: string }) {
  return <label>{label}<input required name={name} type={type} placeholder={placeholder} aria-invalid={!!error} />{error && <small className="field-error">{error}</small>}</label>;
}
