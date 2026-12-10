"use client";
export default function PrintButton({ disabled }: { disabled: boolean }) {
  return <button type="button" disabled={disabled} onClick={() => window.print()} style={{ backgroundColor: "#000C3B", color: "#fff", padding: "8px 14px", borderRadius: 6, fontWeight: 800, fontSize: 14 }}>Print labels</button>;
}
