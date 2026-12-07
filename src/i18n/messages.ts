import type {} from "use-intl";
import en from "../../messages/en.json";
import tr from "../../messages/tr.json";

export const LOCALES = ["tr", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export type Messages = typeof tr;

export const MESSAGES: Record<Locale, Messages> = { tr, en };

/** Turkish lives at the root, English under /en. */
export const LOCALE_PATH: Record<Locale, string> = { tr: "/", en: "/en/" };

declare module "use-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: Messages;
  }
}
