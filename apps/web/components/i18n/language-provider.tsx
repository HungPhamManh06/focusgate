"use client";

import { createContext, useContext, useEffect } from "react";

export type AppLocale = "en" | "vi";

const LanguageContext = createContext<AppLocale>("en");

export function LanguageProvider({
  language,
  children,
}: {
  language: AppLocale;
  children: React.ReactNode;
}) {
  // Keep <html lang> in sync with the chosen UI language for screen readers.
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = language;
    }
  }, [language]);

  return <LanguageContext.Provider value={language}>{children}</LanguageContext.Provider>;
}

export function useLocale(): AppLocale {
  return useContext(LanguageContext);
}
