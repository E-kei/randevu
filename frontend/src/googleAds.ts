// Google Ads conversion events (send_to values from the Google Ads setup).
const SEND_TO: Record<string, string> = {
  PURCHASE: "AW-18650383789/TQsICN6HodIdEK2Lmb1F",
  SIGNUP: "AW-18650383789/SdYaCLTrldIdEK2Lmb1F",
};

export function reportConversion(category: keyof typeof SEND_TO, details: Record<string, unknown> = {}) {
  const g = typeof window !== "undefined" ? (window as any).gtag : undefined;
  if (typeof g !== "function" || !SEND_TO[category]) return;
  g("event", "conversion", { send_to: SEND_TO[category], ...details });
}

// Stripe success page can be reloaded: count each paid checkout once.
export function reportPurchaseOnce(sessionId: string, amountCents: number, currency: string) {
  const key = `ads_conv_${sessionId}`;
  try {
    if (window.localStorage.getItem(key)) return;
    window.localStorage.setItem(key, "1");
  } catch {}
  reportConversion("PURCHASE", { value: (amountCents || 0) / 100, currency: (currency || "usd").toUpperCase(), transaction_id: sessionId });
}

if (typeof window !== "undefined") (window as any).reportConversion = reportConversion;
