"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { emptyInput, sampleInput } from "./sample";
import {
  creditSchema,
  incomeSchema,
  livingSchema,
  paymentSchema,
  planInputSchema,
  settingsSchema,
  travelSchema,
} from "./schema";
import type { PlanInput, Recommendation } from "./types";

export const STORAGE_KEY = "vilno:v1";
export const BACKUP_KEY = "vilno:v1:backup";
const RESCUE_PREFIX = "vilno:v1:rescue-";
const META_KEY = "vilno:meta";

export interface StoredState {
  v: 1;
  input: PlanInput;
  recommendation: Recommendation | null;
  selectedId: string | null;
  isSample: boolean;
  updatedAt: string;
}

export interface LoadIssue {
  kind: "corrupt" | "partial";
  dropped: number;
  rescueKey?: string;
}

export interface ParseResult {
  state: StoredState;
  dropped: number;
}

function fresh(): StoredState {
  return { v: 1, input: emptyInput(), recommendation: null, selectedId: null, isSample: false, updatedAt: new Date().toISOString() };
}

export function hasContent(input: PlanInput): boolean {
  return input.credits.length + input.incomes.length + input.payments.length + input.living.length + input.travel.length > 0;
}

function migrate(rawInput: any): void {
  if (rawInput && Array.isArray(rawInput.incomes)) {
    for (const i of rawInput.incomes) {
      if (i && typeof i === "object" && typeof i.month === "string" && !i.date) {
        i.date = `${i.month}-28`;
        i.dateApprox = true;
      }
    }
  }
  if (rawInput && typeof rawInput === "object" && !Array.isArray(rawInput.incomes)) {
    const old = Number(rawInput.settings?.monthlyIncome);
    rawInput.incomes =
      Number.isFinite(old) && old > 0
        ? [{ id: "income-main", name: "Основний дохід", amount: old, month: rawInput.settings?.startMonth ?? "2000-01", repeat: "monthly", date: `${rawInput.settings?.startMonth ?? "2000-01"}-28`, dateApprox: true }]
        : [];
  }
}

function salvageList<T>(items: unknown, schema: { safeParse(v: unknown): { success: boolean; data?: T } }): { ok: T[]; dropped: number } {
  if (!Array.isArray(items)) return { ok: [], dropped: 0 };
  const ok: T[] = [];
  let dropped = 0;
  for (const item of items) {
    const r = schema.safeParse(item);
    if (r.success) ok.push(r.data as T);
    else dropped++;
  }
  return { ok, dropped };
}

function recommendationOf(data: any): Recommendation | null {
  return data?.recommendation && typeof data.recommendation.headline === "string" ? data.recommendation : null;
}

export function parseStored(raw: string | null): ParseResult | null {
  if (!raw) return null;
  let data: any;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || data.v !== 1 || !data.input || typeof data.input !== "object") return null;
  const rawInput = data.input;
  migrate(rawInput);
  const base = {
    selectedId: typeof data.selectedId === "string" ? data.selectedId : null,
    isSample: Boolean(data.isSample),
    updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : new Date().toISOString(),
  };
  const strict = planInputSchema.safeParse(rawInput);
  if (strict.success) {
    return { state: { v: 1, input: strict.data, recommendation: recommendationOf(data), ...base }, dropped: 0 };
  }
  const empty = emptyInput();
  const settings = settingsSchema.safeParse(rawInput.settings);
  const incomes = salvageList(rawInput.incomes, incomeSchema);
  const credits = salvageList(rawInput.credits, creditSchema);
  const payments = salvageList(rawInput.payments, paymentSchema);
  const living = salvageList(rawInput.living, livingSchema);
  const travel = salvageList(rawInput.travel, travelSchema);
  const dropped = incomes.dropped + credits.dropped + payments.dropped + living.dropped + travel.dropped + (settings.success ? 0 : 1);
  return {
    state: {
      v: 1,
      input: {
        settings: settings.success ? settings.data : empty.settings,
        incomes: incomes.ok,
        credits: credits.ok,
        payments: payments.ok,
        living: living.ok,
        travel: travel.ok,
      },
      recommendation: null,
      ...base,
    },
    dropped,
  };
}

function pruneRescues(keep: number) {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(RESCUE_PREFIX)) keys.push(k);
    }
    keys.sort().slice(0, Math.max(0, keys.length - keep)).forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}

function readMeta(): { lastExportAt?: string } {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

export function usePlanStore() {
  const [state, setState] = useState<StoredState>(fresh);
  const [ready, setReady] = useState(false);
  const [storageOk, setStorageOk] = useState(true);
  const [issue, setIssue] = useState<LoadIssue | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [lastExportAt, setLastExportAt] = useState<string | null>(null);
  const [hasBackup, setHasBackup] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const latest = useRef(state);
  const dirty = useRef(false);
  const loaded = useRef(false);
  latest.current = state;

  const writeNow = useCallback(() => {
    if (!dirty.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(latest.current));
      dirty.current = false;
      setSavedAt(new Date().toISOString());
    } catch {
      setStorageOk(false);
    }
  }, []);

  const snapshot = useCallback(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = parseStored(raw);
      if (raw && parsed && !parsed.state.isSample && hasContent(parsed.state.input)) {
        localStorage.setItem(BACKUP_KEY, raw);
        setHasBackup(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = parseStored(raw);
      if (parsed) {
        setState(parsed.state);
        setSavedAt(parsed.state.updatedAt || null);
        if (parsed.dropped > 0) {
          const rescueKey = `${RESCUE_PREFIX}${Date.now()}`;
          localStorage.setItem(rescueKey, raw as string);
          pruneRescues(3);
          setIssue({ kind: "partial", dropped: parsed.dropped, rescueKey });
        } else if (!parsed.state.isSample && hasContent(parsed.state.input)) {
          localStorage.setItem(BACKUP_KEY, raw as string);
        }
      } else if (raw) {
        const rescueKey = `${RESCUE_PREFIX}${Date.now()}`;
        localStorage.setItem(rescueKey, raw);
        pruneRescues(3);
        setIssue({ kind: "corrupt", dropped: 0, rescueKey });
      }
      setHasBackup(Boolean(localStorage.getItem(BACKUP_KEY)));
      setLastExportAt(readMeta().lastExportAt ?? null);
      if (navigator.storage?.persist) {
        void navigator.storage.persist().then(setPersisted, () => setPersisted(null));
      }
    } catch {
      setStorageOk(false);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!dirty.current) return;
    const t = setTimeout(writeNow, 250);
    return () => clearTimeout(t);
  }, [state, ready, writeNow]);

  useEffect(() => {
    const flush = () => writeNow();
    const onVis = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [writeNow]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      const parsed = parseStored(e.newValue);
      if (parsed && parsed.dropped === 0) {
        dirty.current = false;
        setState(parsed.state);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const commit = (fn: (s: StoredState) => StoredState) => {
    dirty.current = true;
    setState((s) => ({ ...fn(s), updatedAt: new Date().toISOString() }));
  };

  const setInput = useCallback((fn: (i: PlanInput) => PlanInput) => {
    commit((s) => ({ ...s, input: fn(s.input), isSample: false }));
  }, []);
  const setRecommendation = useCallback((recommendation: Recommendation | null) => {
    commit((s) => ({ ...s, recommendation }));
  }, []);
  const setSelectedId = useCallback((selectedId: string | null) => {
    commit((s) => ({ ...s, selectedId }));
  }, []);

  const loadSample = useCallback(() => {
    writeNow();
    snapshot();
    commit(() => ({ v: 1, input: sampleInput(), recommendation: null, selectedId: null, isSample: true, updatedAt: "" }));
  }, [snapshot, writeNow]);

  const reset = useCallback(() => {
    writeNow();
    snapshot();
    commit(() => fresh());
  }, [snapshot, writeNow]);

  const importState = useCallback(
    (raw: string): { ok: boolean; dropped: number } => {
      const parsed = parseStored(raw);
      if (!parsed) return { ok: false, dropped: 0 };
      writeNow();
      snapshot();
      commit(() => ({ ...parsed.state, isSample: false }));
      return { ok: true, dropped: parsed.dropped };
    },
    [snapshot, writeNow],
  );

  const restoreBackup = useCallback((): boolean => {
    try {
      const parsed = parseStored(localStorage.getItem(BACKUP_KEY));
      if (!parsed) return false;
      commit(() => parsed.state);
      return true;
    } catch {
      return false;
    }
  }, []);

  const rescueRaw = useCallback((): string | null => {
    try {
      return issue?.rescueKey ? localStorage.getItem(issue.rescueKey) : null;
    } catch {
      return null;
    }
  }, [issue]);

  const markExported = useCallback(() => {
    const at = new Date().toISOString();
    try {
      localStorage.setItem(META_KEY, JSON.stringify({ ...readMeta(), lastExportAt: at }));
    } catch {
      /* ignore */
    }
    setLastExportAt(at);
  }, []);

  const dismissIssue = useCallback(() => setIssue(null), []);

  return {
    state,
    ready,
    storageOk,
    issue,
    savedAt,
    lastExportAt,
    hasBackup,
    persisted,
    setInput,
    setRecommendation,
    setSelectedId,
    loadSample,
    reset,
    importState,
    restoreBackup,
    rescueRaw,
    markExported,
    dismissIssue,
  };
}
