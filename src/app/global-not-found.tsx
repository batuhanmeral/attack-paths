import type { Metadata } from "next";
import { LOCALE_PATH, LOCALES, MESSAGES } from "@/i18n/messages";
import { THEME_SCRIPT } from "@/lib/theme";
import { fontClasses } from "./fonts";
import "./globals.css";

export const metadata: Metadata = { title: "404" };

/** One static file serves every unknown address, so it speaks both languages. */
export default function NotFound() {
  return (
    <html lang="tr" className={fontClasses} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <main className="grid min-h-dvh place-content-center gap-8 bg-map p-6">
          {LOCALES.map((locale) => (
            <section key={locale} lang={locale}>
              <h1 className="text-xl">{MESSAGES[locale].notFound.title}</h1>
              <a className="underline" href={LOCALE_PATH[locale]}>
                {MESSAGES[locale].notFound.back}
              </a>
            </section>
          ))}
        </main>
      </body>
    </html>
  );
}
