"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { buildCandidates, planSignature } from "@/lib/calc";
import { localRecommendation } from "@/lib/explain";
import { applyPayments } from "@/lib/payments";
import { usePlanStore } from "@/lib/store";
import type { Candidate, Recommendation } from "@/lib/types";
import { Hero } from "./Hero";
import { Result } from "./Result";
import { PaymentsStep } from "./Payments";
import { CreditsStep, LivingStep, MoneyStep, TravelStep } from "./Steps";

const STEPS = [
  { id: "money", label: "Гроші" },
  { id: "credits", label: "Кредити" },
  { id: "payments", label: "Платежі" },
  { id: "travel", label: "Дорога" },
  { id: "living", label: "Життя" },
  { id: "plan", label: "План" },
] as const;
type StepId = (typeof STEPS)[number]["id"];

export function Planner() {
  const store = usePlanStore();
  const { state, ready } = store;
  const { input } = state;
  const [step, setStep] = useState<StepId>("money");
  const [loading, setLoading] = useState(false);
  const plannerRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  const sig = useMemo(() => planSignature(input), [input]);
  const planInput = useMemo(() => applyPayments(input), [input]);
  const onPlan = step === "plan";
  const deferredPlanInput = useDeferredValue(planInput);
  const candidates = useMemo<Candidate[]>(() => (onPlan ? buildCandidates(deferredPlanInput) : []), [onPlan, deferredPlanInput]);
  const rec = state.recommendation;
  const stale = Boolean(rec && rec.inputHash !== sig);

  const plan = useMemo(() => {
    if (candidates.length === 0) return null;
    const id = state.selectedId ?? rec?.chosenId ?? candidates[0].strategy.id;
    return candidates.find((c) => c.strategy.id === id) ?? candidates[0];
  }, [candidates, state.selectedId, rec]);

  const scrollToPlanner = useCallback(() => {
    plannerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const requestAi = useCallback(
    async (local: Recommendation) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      try {
        const res = await fetch("/api/recommend", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ input, inputHash: sig }),
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { recommendation: Recommendation };
        if (data.recommendation?.headline) {
          store.setRecommendation(data.recommendation);
          store.setSelectedId(null);
        }
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        store.setRecommendation({ ...local, note: "Немає зв'язку із сервером AI — показано локальний оптимізатор." });
      } finally {
        if (abortRef.current === ctrl) setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [input, sig, store.setRecommendation, store.setSelectedId],
  );

  const refresh = useCallback(() => {
    const list = candidates.length ? candidates : buildCandidates(planInput);
    const local = localRecommendation(planInput, list, sig);
    store.setRecommendation(local);
    store.setSelectedId(null);
    void requestAi(local);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, planInput, candidates, sig, requestAi]);

  const autoRan = useRef<string | null>(null);
  useEffect(() => {
    if (step !== "plan" || !ready) return;
    if (input.credits.length === 0 && !input.incomes.some((i) => i.amount > 0)) return;
    if (rec && rec.inputHash === sig) return;
    if (autoRan.current === sig) return;
    autoRan.current = sig;
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, ready, sig]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const flash = (t: string) => {
    setMessage(t);
    setTimeout(() => setMessage(null), 4000);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `vilno-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const onImport = async (file?: File) => {
    if (!file) return;
    if (file.size > 200_000) return flash("Файл завеликий.");
    const ok = store.importState(await file.text());
    flash(ok ? "Дані імпортовано." : "Не вдалося прочитати файл.");
  };

  const idx = STEPS.findIndex((s) => s.id === step);
  const go = (id: StepId) => {
    setStep(id);
    setTimeout(() => plannerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  };

  const loadSample = store.loadSample;
  const startSample = useCallback(() => {
    loadSample();
    setStep("plan");
    setTimeout(scrollToPlanner, 60);
  }, [loadSample, scrollToPlanner]);

  return (
    <>
      <Hero onStart={scrollToPlanner} onSample={startSample} />
      {!ready ? (
        <div className="planner" style={{ minHeight: 400 }} aria-busy />
      ) : (
      <main className="planner" ref={plannerRef}>
        <div className="wrap">
          <div className="planner-head">
            <div>
              <h2>Ваш фінансовий план</h2>
              <p>Заповніть кроки — і отримаєте рекомендацію, куди спрямувати кожну гривню.</p>
            </div>
            <div className="tools">
              <button className="btn ghost small" onClick={store.loadSample}>Підставити приклад</button>
              <button className="btn ghost small" onClick={exportJson}>Експорт</button>
              <button className="btn ghost small" onClick={() => fileRef.current?.click()}>Імпорт</button>
              <button
                className="btn danger small"
                onClick={() => {
                  if (confirm("Видалити всі збережені дані з цього браузера?")) store.reset();
                }}
              >
                Очистити
              </button>
              <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
          </div>

          {state.isSample && (
            <div className="banner">
              <span>Зараз показано <b>приклад даних</b>, а не ваші. Змініть будь-яке поле або натисніть «Очистити», щоб почати із власних.</span>
            </div>
          )}
          {!store.storageOk && (
            <div className="banner">Браузер не дозволяє зберігати дані — зміни зникнуть після оновлення сторінки.</div>
          )}
          {message && <div className="banner info" role="status">{message}</div>}

          <div className="steps" role="tablist" aria-label="Кроки">
            {STEPS.map((s, i) => (
              <button key={s.id} role="tab" className="step-tab" aria-selected={step === s.id} onClick={() => go(s.id)}>
                <b>0{i + 1}</b>
                {s.label}
              </button>
            ))}
          </div>

          {step === "money" && <MoneyStep input={input} update={store.setInput} />}
          {step === "credits" && <CreditsStep input={input} update={store.setInput} />}
          {step === "payments" && <PaymentsStep input={input} update={store.setInput} />}
          {step === "travel" && <TravelStep input={input} update={store.setInput} />}
          {step === "living" && <LivingStep input={input} update={store.setInput} />}
          {step === "plan" && plan && (
            <Result
              input={planInput}
              candidates={candidates}
              rec={rec}
              loading={loading}
              stale={stale}
              plan={plan}
              onSelect={store.setSelectedId}
              onRefresh={refresh}
            />
          )}

          <div className="nav-bottom">
            {idx > 0 ? (
              <button className="btn ghost" onClick={() => go(STEPS[idx - 1].id)}>
                ← Назад
              </button>
            ) : (
              <span />
            )}
            {idx < STEPS.length - 1 && (
              <button className="btn" onClick={() => go(STEPS[idx + 1].id)}>
                {STEPS[idx + 1].id === "plan" ? "Показати план" : `Далі: ${STEPS[idx + 1].label}`} →
              </button>
            )}
          </div>
        </div>
      </main>
      )}
      <footer className="footer">
        <div className="wrap">
          <span>Вільно · усі дані зберігаються лише локально у вашому браузері (localStorage).</span>
          <span>Розрахунок орієнтовний і не є індивідуальною фінансовою консультацією. Перевіряйте умови договору з банком.</span>
        </div>
      </footer>
    </>
  );
}
