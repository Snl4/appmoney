"use client";

import { useEffect, useId, useState } from "react";

function group(raw: string, decimals: boolean): string {
  const [int, frac] = raw.split(".");
  const g = int.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  return decimals && frac !== undefined ? `${g}.${frac}` : g;
}

export function NumField({
  label,
  value,
  onChange,
  unit = "₴",
  hint,
  min = 0,
  max = 1e10,
  step,
  decimals,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  unit?: string;
  hint?: string;
  min?: number;
  max?: number;
  step?: number;
  decimals?: boolean;
}) {
  const id = useId();
  const fmt = (v: number) => (v ? group(String(v), Boolean(decimals)) : "");
  const [text, setText] = useState(fmt(value));
  useEffect(() => {
    setText((t) => (Number(t.replace(/\s/g, "").replace(",", ".")) === value ? t : fmt(value)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div className="field">
      {label && <label htmlFor={id}>{label}</label>}
      <div className="input-wrap">
        <input
          id={id}
          type="text"
          inputMode={decimals ? "decimal" : "numeric"}
          autoComplete="off"
          placeholder="0"
          value={text}
          data-step={step}
          onChange={(e) => {
            const raw = e.target.value.replace(/[\s\u00a0]/g, "").replace(",", ".");
            if (raw !== "" && !/^\d*\.?\d*$/.test(raw)) return;
            setText(group(raw, Boolean(decimals)));
            let n = raw === "" || raw === "." ? 0 : Number(raw);
            if (!Number.isFinite(n)) n = 0;
            if (max !== undefined) n = Math.min(max, n);
            onChange(Math.max(min, n));
          }}
        />
        <span className="unit">{unit}</span>
      </div>
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function DateField({
  label,
  value,
  onChange,
  hint,
  min,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  min?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        <input id={id} type="date" value={value} min={min} max="2100-12-31" onChange={(e) => onChange(e.target.value)} />
      </div>
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function TextField({ label, value, onChange, placeholder }: { label?: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const id = useId();
  return (
    <div className="field" style={{ flex: 1 }}>
      {label && <label htmlFor={id}>{label}</label>}
      <input id={id} className="text-input" type="text" maxLength={80} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function TrashIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </svg>
  );
}

export function LogoMark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden>
      <defs>
        <linearGradient id="lm" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#cff56a" />
          <stop offset="1" stopColor="#3fe0c5" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="14" fill="none" stroke="url(#lm)" strokeWidth="2.4" />
      <path d="M6 20c4-8 8 6 12-2s6-6 8-4" fill="none" stroke="url(#lm)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
