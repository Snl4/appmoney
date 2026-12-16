import type { Metadata, Viewport } from "next";
import "@fontsource-variable/unbounded";
import "@fontsource-variable/onest";
import "./globals.css";

export const metadata: Metadata = {
  title: "Вільно — планувальник кредитів і грошей",
  description:
    "Розплануйте, куди спрямувати гроші: платежі за кредитами, дострокове погашення, дорога та щоденні витрати. Дані зберігаються лише у вашому браузері.",
};

export const viewport: Viewport = {
  themeColor: "#061a1d",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uk">
      <body>{children}</body>
    </html>
  );
}
