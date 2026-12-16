"use client";

import { useRef, useState } from "react";
import { hasContent, type LoadIssue, type StoredState } from "@/lib/store";

export function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const time = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("uk-UA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null;

export function BackupBar({
  state,
  savedAt,
  lastExportAt,
  hasBackup,
  persisted,
  issue,
  onExported,
  onImport,
  onRestore,
  rescueRaw,
  onDismissIssue,
}: {
  state: StoredState;
  savedAt: string | null;
  lastExportAt: string | null;
  hasBackup: boolean;
  persisted: boolean | null;
  issue: LoadIssue | null;
  onExported: () => void;
  onImport: (raw: string) => { ok: boolean; dropped: number };
  onRestore: () => boolean;
  rescueRaw: () => string | null;
  onDismissIssue: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const { input } = state;
  const content = hasContent(input) && !state.isSample;
  const stale = content && (!lastExportAt || Date.now() - new Date(lastExportAt).getTime() > 7 * 86_400_000);

  const flash = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(null), 6000);
  };

  const payload = () => JSON.stringify({ ...state, exportedAt: new Date().toISOString(), app: "vilno" }, null, 2);

  const save = () => {
    downloadText(`vilno-${new Date().toISOString().slice(0, 10)}.json`, payload());
    onExported();
    flash("Копію збережено у файл. Тримайте його в безпечному місці.");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(payload());
      onExported();
      flash("JSON скопійовано в буфер обміну.");
    } catch {
      flash("Не вдалося скопіювати — скористайтеся збереженням у файл.");
    }
  };

  const pick = async (file?: File) => {
    if (!file) return;
    if (file.size > 2_000_000) return flash("Файл завеликий.");
    if (content && !confirm("Поточні дані буде замінено даними з файлу. Попередню версію можна буде повернути кнопкою «Повернути попередню версію». Продовжити?")) return;
    const r = onImport(await file.text());
    flash(
      !r.ok
        ? "Не вдалося прочитати файл — це не копія «Вільно»."
        : r.dropped > 0
          ? `Імпортовано, але ${r.dropped} запис(ів) пошкоджено й пропущено.`
          : "Дані відновлено з файлу.",
    );
  };

  const restore = () => {
    if (content && !confirm("Замінити поточні дані попередньою збереженою версією?")) return;
    flash(onRestore() ? "Попередню версію повернуто." : "Резервної копії немає.");
  };

  const downloadRescue = () => {
    const raw = rescueRaw();
    if (raw) downloadText(`vilno-rescue-${new Date().toISOString().slice(0, 10)}.json`, raw);
  };

  const counts = [
    input.credits.length ? `кредитів: ${input.credits.length}` : null,
    input.incomes.length ? `надходжень: ${input.incomes.length}` : null,
    input.payments.length ? `платежів: ${input.payments.length}` : null,
  ].filter(Boolean);

  return (
    <div className="backup" aria-label="Збереження даних">
      {issue && (
        <div className="banner" role="alert">
          <span>
            {issue.kind === "corrupt"
              ? "Не вдалося прочитати раніше збережені дані. Нічого не видалено: їх копію збережено в браузері."
              : `Частину збережених записів (${issue.dropped}) не вдалося прочитати — решту завантажено. Оригінал збережено в браузері.`}
          </span>
          <span className="tools">
            <button className="btn ghost small" onClick={downloadRescue}>
              Завантажити оригінал файлом
            </button>
            <button className="btn ghost small" onClick={onDismissIssue}>
              Закрити
            </button>
          </span>
        </div>
      )}
      <div className="backup-row">
        <div className="backup-status">
          <i className={`dot ${state.updatedAt ? "" : "off"}`} />
          <span>
            {state.isSample ? "Приклад даних (не зберігається як ваші)" : "Зміни зберігаються автоматично в цьому браузері"}
            {savedAt && !state.isSample ? ` · ${time(savedAt)}` : ""}
            {counts.length ? ` · ${counts.join(", ")}` : ""}
          </span>
        </div>
        <div className="tools">
          <button className="btn small" onClick={save}>
            Зберегти копію у файл
          </button>
          <button className="btn ghost small" onClick={copy}>
            Скопіювати
          </button>
          <button className="btn ghost small" onClick={() => fileRef.current?.click()}>
            Відновити з файлу
          </button>
          {hasBackup && (
            <button className="btn ghost small" onClick={restore}>
              Повернути попередню версію
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      </div>
      {stale && (
        <div className="banner" style={{ marginTop: 12, marginBottom: 0 }}>
          <span>
            {lastExportAt ? `Остання копія файлом — ${time(lastExportAt)}.` : "Ви ще не зберігали копію даних файлом."} Дані лежать лише у вашому браузері — збережіть копію, щоб не втратити їх
            при очищенні браузера чи зміні пристрою.
          </span>
          <button className="btn small" onClick={save}>
            Зберегти копію
          </button>
        </div>
      )}
      {persisted === false && content && <p className="muted" style={{ fontSize: 13, margin: "10px 0 0" }}>Браузер може очистити сайт-дані при нестачі місця — тому корисно мати копію файлом.</p>}
      {msg && (
        <div className="banner info" role="status" style={{ marginTop: 12, marginBottom: 0 }}>
          {msg}
        </div>
      )}
    </div>
  );
}
