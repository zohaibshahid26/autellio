import { ImageResponse } from "next/og";

// Link preview for the portal, chat and social cards (Open Graph and Twitter). Generated at build time.
export const alt = "Autellio.ai: Did the recall fix hold? AI agents find out.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0e1925", padding: "72px 80px", color: "#ffffff" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 40, fontWeight: 700 }}>
          <svg width="66" height="42" viewBox="0 0 22 14">
            <path d="M6 0.5H20.5a1 1 0 0 1 1 1V12.5a1 1 0 0 1-1 1H6L0.5 7Z" fill="#f2b53a" stroke="#ffffff" strokeWidth="1" />
            <circle cx="6.5" cy="7" r="1.8" fill="#0e1925" stroke="#ffffff" strokeWidth="1" />
          </svg>
          <span style={{ display: "flex" }}>
            Autellio<span style={{ color: "#9db8ff" }}>.ai</span>
          </span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -1.5 }}>Did the recall fix hold?</div>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -1.5 }}>AI agents find out.</div>
        </div>
        <div style={{ display: "flex", fontSize: 30, color: "#a9b6c3" }}>
          Type any car. Three AI agents investigate its public NHTSA complaints and recalls, with evidence for every claim.
        </div>
      </div>
    ),
    size,
  );
}
