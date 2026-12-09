"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { authClient } from "@/lib/auth-client";
import {
  AUTH_CHANGE_EVENT,
  clearGuestSession,
  emitAuthChanged,
  getGuestSession,
  saveGuestSession,
  type GuestSession,
} from "@/lib/guestStorage";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  image?: string | null;
  avatar?: string | null;
  role?: string;
  isGuest?: boolean;
}

export function useAuth() {
  const { data: session, isPending } = authClient.useSession();
  const [guestSession, setGuestSession] = useState<GuestSession | null>(() =>
    getGuestSession(),
  );

  useEffect(() => {
    const syncGuest = () => setGuestSession(getGuestSession());
    window.addEventListener(AUTH_CHANGE_EVENT, syncGuest);
    window.addEventListener("storage", syncGuest);
    return () => {
      window.removeEventListener(AUTH_CHANGE_EVENT, syncGuest);
      window.removeEventListener("storage", syncGuest);
    };
  }, []);

  useEffect(() => {
    if (session?.session?.token) {
      clearGuestSession();
      setGuestSession(null);
      localStorage.setItem("jamit_token", session.session.token);
    } else if (!isPending) {
      const activeGuest = getGuestSession();
      if (activeGuest?.token) {
        localStorage.setItem("jamit_token", activeGuest.token);
      } else {
        localStorage.removeItem("jamit_token");
      }
    }
  }, [session, isPending]);

  const sessionUser = session?.user ?? null;
  const user = useMemo<AuthUser | null>(() => {
    if (sessionUser) {
      return { ...sessionUser, avatar: sessionUser.image, isGuest: false };
    }
    if (guestSession?.user) {
      return { ...guestSession.user, avatar: null, isGuest: true };
    }
    return null;
  }, [sessionUser, guestSession]);
  const loading = isPending;

  const login = useCallback((provider: "google" | "discord" = "google") => {
    sessionStorage.setItem("returnUrl", window.location.pathname);
    authClient.signIn.social({ provider, callbackURL: window.location.origin });
  }, []);

  const loginAsGuest = useCallback(async (name?: string) => {
    const res = await fetch(`${API_URL}/api/auth/guest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(name ? { name } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.token || !data?.user) {
      throw new Error(data?.error || "Unable to start guest session");
    }
    saveGuestSession(data as GuestSession);
    setGuestSession(data as GuestSession);
    return data as GuestSession;
  }, []);

  const logout = useCallback(async () => {
    clearGuestSession();
    setGuestSession(null);
    localStorage.removeItem("jamit_token");
    localStorage.removeItem("jamit_room");
    emitAuthChanged();
    if (sessionUser) {
      await authClient.signOut();
    }
  }, [sessionUser]);

  return { user, loading, login, loginAsGuest, logout };
}
