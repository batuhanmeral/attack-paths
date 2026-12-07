import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/Providers";
import { MESSAGES, type Locale } from "@/i18n/messages";
import { fontClasses } from "./fonts";
import "./globals.css";

export function Document({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <html lang={locale} className={fontClasses}>
      <body>
        <Providers locale={locale} messages={MESSAGES[locale]}>
          {children}
        </Providers>
      </body>
    </html>
  );
}

export function metadataFor(locale: Locale): Metadata {
  const { app } = MESSAGES[locale];
  return { title: `${app.name}: ${app.tagline}`, description: app.description };
}

export const viewport: Viewport = { themeColor: "#f5f8f3" };
