"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { emptyInput, sampleInput } from "./sample";
import { planInputSchema } from "./schema";
import type { PlanInput, Recommendation } from "./types";

export const STORAGE_KEY = "vilno:v1";

export interface StoredState {
  v: 1;
  input: PlanInput;
  recommendation: Recommendation | null;
  selectedId: string | null;
  isSample: boolean;
  updatedAt: string;
}

function fresh(): StoredState {
  return { v: 1, input: emptyInput(), recommendation: null, selectedId: null, isSample: false, updatedAt: new Date().toISOString() };
}

export function parseStored(raw: string | null): StoredState | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (data?.v !== 1) return null;
    const rawInput = data.input;
    if (rawInput && typeof rawInput === "object" && !Array.isArray(rawInput.incomes)) {
      const old = Number(rawInput.settings?.monthlyIncome);
      rawInput.incomes =
        Number.isFinite(old) && old > 0
          ? [{ id: "income-main", name: "Основний дохід", amount: old, month: rawInput.settings?.startMonth ?? "2000-01", repeat: "monthly" }]
          : [];
    }
    const input = planInputSchema.safeParse(rawInput);
    if (!input.success) return null;
    return {
      v: 1,
      input: input.data,
      recommendation: data.recommendation && typeof data.recommendation.headline === "string" ? data.recommendation : null,
      selectedId: typeof data.selectedId === "string" ? data.selectedId : null,
      isSample: Boolean(data.isSample),
      updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function usePlanStore() {
  const [state, setState] = useState<StoredState>(fresh);
  const [ready, setReady] = useState(false);
  const [storageOk, setStorageOk] = useState(true);
  const first = useRef(true);

  useEffect(() => {
    try {
      const loaded = parseStored(localStorage.getItem(STORAGE_KEY));
      if (loaded) setState(loaded);
    } catch {
      setStorageOk(false);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        setStorageOk(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [state, ready]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      const loaded = parseStored(e.newValue);
      if (loaded) setState(loaded);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const touch = (s: StoredState): StoredState => ({ ...s, updatedAt: new Date().toISOString() });

  const setInput = useCallback((fn: (i: PlanInput) => PlanInput) => {
    setState((s) => touch({ ...s, input: fn(s.input), isSample: false }));
  }, []);
  const setRecommendation = useCallback((recommendation: Recommendation | null) => {
    setState((s) => touch({ ...s, recommendation }));
  }, []);
  const setSelectedId = useCallback((selectedId: string | null) => {
    setState((s) => touch({ ...s, selectedId }));
  }, []);
  const loadSample = useCallback(() => {
    setState(touch({ v: 1, input: sampleInput(), recommendation: null, selectedId: null, isSample: true, updatedAt: "" }));
  }, []);
  const reset = useCallback(() => {
    setState(fresh());
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, []);
  const importState = useCallback((raw: string): boolean => {
    const loaded = parseStored(raw);
    if (!loaded) return false;
    setState(touch(loaded));
    return true;
  }, []);

  return { state, ready, storageOk, setInput, setRecommendation, setSelectedId, loadSample, reset, importState };
}
