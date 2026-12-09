"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { clearGuestSession, emitAuthChanged } from "@/lib/guestStorage";

interface LocalAuthFormProps {
  defaultRedirect?: string;
}

const isDev = process.env.NODE_ENV !== "production";
const DEV_EMAIL = "dev@jamit.local";
const DEV_PASSWORD = "devpassword123";
const DEV_NAME = "Local Dev";

export function LocalAuthForm({ defaultRedirect = "/browse" }: LocalAuthFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const finishAuth = (token?: string | null) => {
    clearGuestSession();
    if (token) {
      localStorage.setItem("jamit_token", token);
    }
    emitAuthChanged();
    const returnUrl = sessionStorage.getItem("returnUrl");
    if (returnUrl) {
      sessionStorage.removeItem("returnUrl");
      router.replace(returnUrl);
    } else {
      router.replace(defaultRedirect);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res =
        mode === "signup"
          ? await authClient.signUp.email({
              email: email.trim(),
              password,
              name: name.trim() || email.split("@")[0] || "Listener",
            })
          : await authClient.signIn.email({
              email: email.trim(),
              password,
            });

      if (res.error) {
        setError(res.error.message || "Authentication failed");
        return;
      }
      finishAuth(res.data?.token);
    } catch {
      setError("Unable to reach server");
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDevLogin = async () => {
    setError("");
    setBusy(true);
    try {
      const signInRes = await authClient.signIn.email({
        email: DEV_EMAIL,
        password: DEV_PASSWORD,
      });
      if (!signInRes.error) {
        finishAuth(signInRes.data?.token);
        return;
      }
      const signUpRes = await authClient.signUp.email({
        email: DEV_EMAIL,
        password: DEV_PASSWORD,
        name: DEV_NAME,
      });
      if (signUpRes.error) {
        setError(signUpRes.error.message || "Quick login failed");
        return;
      }
      finishAuth(signUpRes.data?.token);
    } catch {
      setError("Unable to reach server");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 pt-4 border-t border-white/15 text-left">
      {isDev && (
        <button
          type="button"
          disabled={busy}
          onClick={handleQuickDevLogin}
          className="w-full rounded-lg py-1.5 mb-3 bg-[#334EAC] hover:bg-[#3f5ec9] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {busy ? "Signing in..." : "Quick Local Dev Login"}
        </button>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-2">
        {mode === "signup" && (
          <input
            type="text"
            placeholder="Display name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="w-full rounded-lg px-3 py-1.5 text-sm bg-white/10 text-white placeholder-white/45 border border-white/15 focus:outline-none focus:border-white/40"
          />
        )}
        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="w-full rounded-lg px-3 py-1.5 text-sm bg-white/10 text-white placeholder-white/45 border border-white/15 focus:outline-none focus:border-white/40"
        />
        <input
          type="password"
          placeholder="Password (min 8 chars)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          required
          className="w-full rounded-lg px-3 py-1.5 text-sm bg-white/10 text-white placeholder-white/45 border border-white/15 focus:outline-none focus:border-white/40"
        />
        {error && <p className="text-xs text-red-400">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg py-1.5 bg-white/15 hover:bg-white/25 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {mode === "signup" ? "Create local account" : "Sign in with email"}
        </button>
      </form>

      <button
        type="button"
        onClick={() => {
          setError("");
          setMode((m) => (m === "signin" ? "signup" : "signin"));
        }}
        className="mt-2 w-full text-center text-xs text-white/60 hover:text-white transition-colors cursor-pointer"
      >
        {mode === "signin"
          ? "Need a separate local account? Sign up"
          : "Already have a local account? Sign in"}
      </button>
    </div>
  );
}
