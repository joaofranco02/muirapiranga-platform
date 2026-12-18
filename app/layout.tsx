import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Muirapiranga Incorporações S.A. — Operações & Governança",
  description:
    "Sistema operacional, controle de alçadas, gestão de distratos e inteligência analítica da Muirapiranga Incorporações S.A.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
