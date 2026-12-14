import { useState, type FormEvent } from "react";
import TurnstileWidget from "./TurnstileWidget";

export default function PartnerInquiryForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [token, setToken] = useState("");
  const [resetKey, setResetKey] = useState(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) {
      setError("Please complete the security verification before submitting.");
      return;
    }

    const form = event.currentTarget;
    const data = new FormData(form);
    if (String(data.get("_honey") || "")) return;

    setBusy(true);
    setError("");

    try {
      const payload = Object.fromEntries(data.entries());
      const response = await fetch("/api/secure-form-submission", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ ...payload, formType: "partner", turnstileToken: token })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Submission failed");

      form.reset();
      setToken("");
      setSuccess(true);
    } catch (caught) {
      setToken("");
      setResetKey(value => value + 1);
      setError(caught instanceof Error ? caught.message : "We could not send the inquiry. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (success) return <div className="contact-thanks" role="status">
    <span>✓</span>
    <h2>Inquiry submitted.</h2>
    <p>Thank you. The Sociapi team will review your partnership inquiry.</p>
  </div>;

  return <form onSubmit={submit} noValidate className="contact-form">
    <input type="hidden" name="_subject" value="Partnership inquiry from Sociapi website" />
    <label className="form-honey" aria-hidden="true">Leave empty<input name="_honey" tabIndex={-1} autoComplete="off" /></label>
    <label>Name<input required name="name" autoComplete="name" /></label>
    <label>Organization<input required name="organization" /></label>
    <label>Email<input required type="email" name="email" autoComplete="email" /></label>
    <label>Partnership type<select name="type"><option>Corporate partnership</option><option>Sponsorship</option><option>University collaboration</option><option>Community partnership</option><option>Event partnership</option></select></label>
    <label className="full">How would you like to collaborate?<textarea required name="message" minLength={15} /></label>
    <div className="full"><TurnstileWidget resetKey={resetKey} onVerify={setToken} onExpire={() => setToken("")} onError={() => setToken("")} /></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="button" disabled={busy || !token}>{busy ? "Sending…" : "Send partnership inquiry"}</button>
  </form>;
}