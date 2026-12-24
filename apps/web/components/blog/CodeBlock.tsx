"use client";

import { useEffect, useState } from "react";

type CodeBlockProps = {
  code: string;
  label: string;
  copy?: boolean;
};

export function CodeBlock({ code, label, copy }: CodeBlockProps) {
  const [copied, setCopied] = useState(0);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(0), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied((count) => count + 1);
    } catch {
      setCopied(0);
    }
  }

  return (
    <div className="code-block">
      {copy && (
        <button type="button" onClick={copyCode} aria-live="polite">
          {copied ? "Copied" : "Copy"}
        </button>
      )}
      <pre tabIndex={0} role="region" aria-label={label}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
