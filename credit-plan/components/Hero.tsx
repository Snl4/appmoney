import { memo } from "react";
import { LogoMark } from "./ui";

export const Hero = memo(function Hero({ onStart, onSample }: { onStart: () => void; onSample: () => void }) {
  return (
    <header className="hero">
      <svg className="hero-art" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden>
        <defs>
          <linearGradient id="g1" x1="0" x2="1">
            <stop offset="0" stopColor="#3fe0c5" stopOpacity="0" />
            <stop offset="0.5" stopColor="#3fe0c5" stopOpacity="0.8" />
            <stop offset="1" stopColor="#cff56a" stopOpacity="0.2" />
          </linearGradient>
        </defs>
        {Array.from({ length: 14 }).map((_, i) => (
          <path
            key={i}
            d={`M-100 ${620 + i * 18} C 200 ${380 + i * 22}, 520 ${860 - i * 12}, 820 ${560 + i * 10} S 1300 ${180 + i * 24}, 1560 ${300 + i * 16}`}
            stroke="url(#g1)"
            strokeWidth={i % 4 === 0 ? 1.6 : 0.8}
            opacity={0.18 + (i % 5) * 0.09}
          />
        ))}
        <path className="flow" d="M-100 700 C 240 460, 560 900, 860 600 S 1300 240, 1560 360" stroke="#cff56a" strokeWidth="2" opacity="0.7" />
        <path className="flow slow" d="M-100 760 C 260 520, 600 960, 900 660 S 1320 300, 1560 420" stroke="#3fe0c5" strokeWidth="1.6" opacity="0.6" />
        <circle cx="1180" cy="190" r="170" fill="none" stroke="#3fe0c5" strokeOpacity="0.18" />
        <circle cx="1180" cy="190" r="110" fill="none" stroke="#cff56a" strokeOpacity="0.22" />
        <circle cx="1180" cy="190" r="6" fill="#cff56a" />
      </svg>

      <div className="topbar">
        <span className="mark">
          <LogoMark />
          ВІЛЬНО
        </span>
        <span className="pill">
          <i className="dot" />
          Дані лишаються у вашому браузері
        </span>
      </div>

      <div className="hero-body">
        <p className="eyebrow">Планувальник кредитів і грошей</p>
        <h1 className="wordmark">Вільно</h1>
        <p className="hero-lead">
          Розкладіть дохід між кредитами, достроковим погашенням, дорогою та життям — і дізнайтеся, коли ви справді станете вільні від боргів.
        </p>
        <div className="hero-actions">
          <button className="btn" onClick={onStart}>
            Скласти план
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M12 5v14M5 12l7 7 7-7" />
            </svg>
          </button>
          <button className="btn ghost" onClick={onSample}>
            Подивитись на прикладі
          </button>
        </div>
      </div>

      <div className="hero-foot">
        <span>Розрахунок за датами платежів</span>
        <span>AI-рекомендація з поясненням</span>
        <span>Працює без акаунта</span>
      </div>
    </header>
  );
});
