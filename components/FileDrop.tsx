"use client";

// Drag files from the desktop onto anything wrapped in this: it outlines itself while files are
// over it and hands them to onFiles when they're dropped. Only files count (not dragged text or
// cards), and the choose-a-file button inside still works for keyboard and phone users.
import { useRef, useState } from "react";

export function FileDrop({ onFiles, disabled, label = "Drop to upload", children, className, style }: {
  onFiles: (files: File[]) => void; disabled?: boolean; label?: string; children: React.ReactNode; className?: string; style?: React.CSSProperties;
}) {
  const [over, setOver] = useState(false);
  const depth = useRef(0); // dragenter/leave fire for every child, so count them
  const isFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types ?? []).includes("Files");

  return (
    <div
      className={className}
      style={{ ...style, position: "relative" }}
      onDragEnter={e => { if (disabled || !isFiles(e)) return; e.preventDefault(); depth.current++; setOver(true); }}
      onDragOver={e => { if (disabled || !isFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }}
      onDragLeave={e => { if (disabled || !isFiles(e)) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); }}
      onDrop={e => {
        if (disabled || !isFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length) onFiles(files);
      }}
    >
      {children}
      {over && (
        <div aria-hidden="true" className="flex items-center justify-center text-sm font-bold"
          style={{ position: "absolute", inset: 0, zIndex: 5, pointerEvents: "none", border: "2px dashed var(--nl-accent, #8fb3ff)", background: "color-mix(in srgb, var(--nl-bg, #0b1033) 82%, transparent)", color: "var(--nl-text, #fff)" }}>
          {label}
        </div>
      )}
    </div>
  );
}
