"use client";
// The basic-login invite link for a new staff member, to copy and send if the email doesn't arrive.
import { useState } from "react";

export default function InviteLink({ name, invite, onClose }: { name: string; invite: { link: string; emailed: boolean }; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? invite.link : `${window.location.origin}${invite.link}`;
  return (
    <div role="status" className="flex flex-col gap-2 p-3 text-sm" style={{ background: "var(--tws-accent-light)", border: "1px solid var(--tws-line)" }}>
      <strong>{name} has a login invite{invite.emailed ? " (emailed to them)" : ""}.</strong>
      <span>{invite.emailed ? "If it doesn't arrive, send them this link" : "Send them this link"} to set their password. It works for 7 days.</span>
      <div className="flex gap-2 flex-wrap items-center">
        <code className="px-2 py-1 break-all" style={{ background: "var(--tws-card)", userSelect: "all" }}>{url}</code>
        <button type="button" className="font-semibold" style={{ color: "var(--tws-accent-ink)" }}
          onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopied(false); } }}>{copied ? "Copied" : "Copy"}</button>
        <button type="button" className="font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
