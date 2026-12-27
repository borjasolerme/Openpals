"use client";

import { useEffect, useState } from "react";

type CodeBlockProps = {
  code: string;
  label: string;
  copy?: boolean;
  wrap?: boolean;
};

export function CodeBlock({ code, label, copy, wrap }: CodeBlockProps) {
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
    <div className={wrap ? "code-block code-block-wrap" : "code-block"}>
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
