"use client";

import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("ZeroQ global application error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", padding: "24px", background: "#04130d", color: "#f4fff8", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ width: "100%", maxWidth: "480px", padding: "28px", border: "1px solid rgba(198,241,53,.18)", borderRadius: "20px", background: "rgba(255,255,255,.04)" }}>
          <p style={{ color: "#C6F135", fontSize: "12px", letterSpacing: ".16em", fontWeight: 700 }}>ZEROQ · RECOVERY</p>
          <h1 style={{ fontSize: "26px", lineHeight: 1.2, margin: "12px 0" }}>We hit a temporary problem.</h1>
          <p style={{ color: "#b5c9bc", lineHeight: 1.6 }}>The page could not finish loading. Retry below. If you were submitting a registration, check whether a ZeroQ ID was issued before submitting again.</p>
          <button onClick={() => reset()} style={{ marginTop: "20px", width: "100%", padding: "14px", border: 0, borderRadius: "12px", background: "#C6F135", color: "#07130b", fontWeight: 700 }}>Try again</button>
          <a href="/" style={{ display: "block", marginTop: "14px", textAlign: "center", color: "#d7e6db" }}>Return to ZeroQ home</a>
        </main>
      </body>
    </html>
  );
}
