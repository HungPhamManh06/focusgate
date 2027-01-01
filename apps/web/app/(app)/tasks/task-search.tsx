"use client";

import { Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { Input } from "@/components/ui/input";

export function TaskSearch({ initialQuery }: { initialQuery?: string }) {
  const isVi = useLocale() === "vi";
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const urlQuery = searchParams.get("q") ?? initialQuery ?? "";
  const [query, setQuery] = useState(urlQuery);

  useEffect(() => {
    setQuery(urlQuery);
  }, [urlQuery]);

  // FocusGate 25.0: Press '/' to focus task search, 'Escape' to clear & blur
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        const isEditable = (e.target as HTMLElement | null)?.isContentEditable;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || isEditable) return;
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function commitQuery(nextValue: string) {
    const trimmed = nextValue.trim();
    const params = new URLSearchParams(searchParams.toString());
    if (trimmed) {
      params.set("q", trimmed);
    } else {
      params.delete("q");
    }
    const qs = params.toString();
    startTransition(() => {
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    });
  }

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === urlQuery.trim()) return;
    const handle = window.setTimeout(() => commitQuery(query), 250);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, urlQuery]);

  return (
    <form
      action={pathname}
      onSubmit={(event) => {
        event.preventDefault();
        commitQuery(query);
      }}
      className="relative"
      role="search"
    >
      <Search
        className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted"
        aria-hidden
      />
      <Input
        ref={inputRef}
        name="q"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            if (query) {
              setQuery("");
              commitQuery("");
            }
            inputRef.current?.blur();
          }
        }}
        placeholder={isVi ? "Tìm nhiệm vụ…" : "Search tasks…"}
        aria-label={isVi ? "Tìm nhiệm vụ" : "Search tasks"}
        className="h-12 w-full pl-10 pr-10 text-[16px] sm:h-9 sm:w-[210px] sm:pl-8 sm:pr-8 sm:text-[12px]"
      />
      {query ? (
        <button
          type="button"
          onClick={() => {
            setQuery("");
            commitQuery("");
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
          className="absolute right-1.5 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink sm:right-2 sm:size-5"
        >
          <X className="size-4 sm:size-3" />
        </button>
      ) : (
        <kbd
          aria-hidden
          className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted sm:inline-block"
        >
          /
        </kbd>
      )}
    </form>
  );
}
