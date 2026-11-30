"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { TWA_COOKIE, TWA_QUERY_PARAM, TWA_QUERY_VALUE, TWA_STORAGE_KEY, isTwaReferrer, isTwaStoreParam } from "@/lib/twa";

const TwaContext = createContext(false);

function readCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((p) => p.trim() === `${TWA_COOKIE}=1`);
}

function writeCookie(on: boolean) {
  if (typeof document === "undefined") return;
  if (on) {
    const maxAge = 60 * 60 * 24 * 30;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${TWA_COOKIE}=1; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
  } else {
    document.cookie = `${TWA_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  }
}

function launchSignals(): boolean {
  if (typeof window === "undefined") return false;
  const store = new URLSearchParams(window.location.search).get(TWA_QUERY_PARAM);
  return isTwaStoreParam(store) || isTwaReferrer(document.referrer);
}

export function TwaProvider({ serverTwa, children }: { serverTwa?: boolean; children: ReactNode }) {
  const [twa, setTwa] = useState(Boolean(serverTwa));

  useEffect(() => {
    const launched = launchSignals();
    if (launched) {
      try {
        sessionStorage.setItem(TWA_STORAGE_KEY, "1");
      } catch {
        /* private mode */
      }
      writeCookie(true);
      setTwa(true);
      return;
    }
    let stored = false;
    try {
      stored = sessionStorage.getItem(TWA_STORAGE_KEY) === "1";
    } catch {
      stored = false;
    }
    if (stored) {
      writeCookie(true);
      setTwa(true);
      return;
    }
    // Normal browser or a PWA installed from the website: never treat
    // display-mode standalone alone as Play TWA, and clear a leftover cookie
    // so website Stripe checkout keeps working.
    if (readCookie()) writeCookie(false);
    setTwa(false);
  }, []);

  return <TwaContext.Provider value={twa}>{children}</TwaContext.Provider>;
}

export function useTwa(): boolean {
  return useContext(TwaContext);
}

/** Hide children inside the Play TWA; render them on the website. */
export function HideInTwa({ children }: { children: ReactNode }) {
  const twa = useTwa();
  if (twa) return null;
  return <>{children}</>;
}
