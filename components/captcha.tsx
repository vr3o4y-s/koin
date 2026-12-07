"use client";

import Script from "next/script";
import { useEffect, useRef } from "react";

// Cloudflare Turnstile. Only shown when NEXT_PUBLIC_TURNSTILE_SITE_KEY is set; the same site's
// secret key goes in Supabase (Authentication → Attack Protection), which then checks the token.
// The widget puts its token in a hidden input named "captcha_token" inside the form.

type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

export const captchaEnabled = !!SITE_KEY;

/** `resetKey` should change after each submit: a token works only once. */
export function Captcha({ resetKey }: { resetKey?: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);

  function mount() {
    if (!SITE_KEY || !box.current || !window.turnstile || widget.current) return;
    widget.current = window.turnstile.render(box.current, {
      sitekey: SITE_KEY,
      theme: "auto",
      "response-field-name": "captcha_token",
    });
  }

  useEffect(() => {
    mount();
    return () => {
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, []);

  useEffect(() => {
    if (widget.current) window.turnstile?.reset(widget.current);
  }, [resetKey]);

  if (!SITE_KEY) return null;
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={mount} />
      <div ref={box} className="min-h-[65px]" />
    </>
  );
}
