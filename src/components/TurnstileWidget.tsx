import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: Record<string, unknown>) => string;
      reset: (widgetId?: string) => void;
    };
  }
}

type TurnstileWidgetProps = {
  onVerify: (token: string) => void;
  onExpire: () => void;
  onError?: () => void;
  resetKey?: number;
  action?: string;
};

export default function TurnstileWidget({ onVerify, onExpire, onError, resetKey = 0, action = "sociapi-form" }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

  useEffect(() => {
    if (!siteKey) {
      setLoadError(true);
      return;
    }

    let cancelled = false;

    function renderWidget() {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      containerRef.current.innerHTML = "";
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        appearance: "always",
        execution: "render",
        action,
        callback: (token: string) => onVerify(token),
        "expired-callback": () => onExpire(),
        "error-callback": () => {
          onExpire();
          onError?.();
        }
      });
    }

    const existing = document.querySelector<HTMLScriptElement>('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]');
    if (existing) {
      if (window.turnstile) renderWidget();
      else existing.addEventListener("load", renderWidget, { once: true });
    } else {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.addEventListener("load", renderWidget, { once: true });
      script.addEventListener("error", () => setLoadError(true), { once: true });
      document.head.appendChild(script);
    }

    return () => {
      cancelled = true;
    };
  }, [siteKey, resetKey, action]);

  if (!siteKey || loadError) {
    return <p className="form-error" role="alert">Security verification could not load. Please refresh and try again.</p>;
  }

  return <div className="turnstile-wrap" ref={containerRef} aria-label="Cloudflare security verification" />;
}
