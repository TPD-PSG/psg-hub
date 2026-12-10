"use client";
import { signOut } from "next-auth/react";

export default function SignOutButton() {
  return <button type="button" onClick={() => signOut({ callbackUrl: "/login" })} className="font-semibold" style={{ color: "var(--psg-accent, #4f7cff)", background: "none", border: 0, padding: 0, cursor: "pointer" }}>Sign out</button>;
}
