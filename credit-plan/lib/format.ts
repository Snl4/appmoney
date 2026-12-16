const nf = new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export function uah(n: number, decimals = false): string {
  const v = Number.isFinite(n) ? n : 0;
  return `${(decimals ? nf2 : nf).format(Math.round(decimals ? v * 100 : v) / (decimals ? 100 : 1))} ₴`;
}

export function plural(n: number, forms: [string, string, string]): string {
  const a = Math.abs(Math.round(n));
  const mod10 = a % 10;
  const mod100 = a % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

export function monthsText(n: number): string {
  if (n >= 12) {
    const y = Math.floor(n / 12);
    const m = n % 12;
    const ys = `${y} ${plural(y, ["рік", "роки", "років"])}`;
    return m ? `${ys} ${m} ${plural(m, ["місяць", "місяці", "місяців"])}` : ys;
  }
  return `${n} ${plural(n, ["місяць", "місяці", "місяців"])}`;
}

export function pct(n: number): string {
  return `${new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 1 }).format(n)}%`;
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}
