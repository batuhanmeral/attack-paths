"use client";

import type { ReactNode } from "react";
import { IntlProvider } from "use-intl";
import type { Locale, Messages } from "@/i18n/messages";

export function Providers({ locale, messages, children }: { locale: Locale; messages: Messages; children: ReactNode }) {
  return (
    <IntlProvider locale={locale} messages={messages} timeZone="UTC">
      {children}
    </IntlProvider>
  );
}
