"use client";

import { createContext, useContext, useEffect } from "react";

export type AppLocale = "en" | "vi";

const LanguageContext = createContext<AppLocale>("en");

export function LanguageProvider({
  language,
  children,
  syncDocument = true,
}: {
  language: AppLocale;
  syncDocument?:boolean;
  children: React.ReactNode;
}) {
  // Keep <html lang> in sync with the chosen UI language for screen readers.
  useEffect(() => {
    if (syncDocument && typeof document !== "undefined") {
      document.documentElement.lang = language;
    }
  }, [language,syncDocument]);

  return <LanguageContext.Provider value={language}>{children}</LanguageContext.Provider>;
}

export function useLocale(): AppLocale {
  return useContext(LanguageContext);
}
