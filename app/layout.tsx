import type { Metadata } from "next";
import { Source_Sans_3 } from "next/font/google";
import "./globals.css";

const sourceSans = Source_Sans_3({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  variable: "--font-interface",
});

export const metadata: Metadata = {
  title: "Organizze — Suas finanças, no seu ritmo",
  description: "Um jeito simples e bonito de cuidar do seu dinheiro.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={sourceSans.variable} suppressHydrationWarning>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var theme=localStorage.getItem("organizze:theme")||"dark";document.documentElement.dataset.theme=theme;}catch{document.documentElement.dataset.theme="dark";}`,
          }}
        />
        {children}
      </body>
    </html>
  );
}
