"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { LocalAuthForm } from "@/components/LocalAuthForm";
import { SocialLoginButtons } from "@/components/SocialLoginButtons";

function LoginCard() {
  return (
    <div className="w-80 p-5 text-center bg-black/35 backdrop-blur-sm rounded-[24px] border border-white/30">
      <div className="flex flex-col mb-12 gap-1">
        <p className="text-white text-3xl text-left leading-snug">
          Login to Jam It
        </p>
        <p className="text-white/60 text-xl text-left leading-snug">
          Your next favorite <br /> song is waiting{"."}
        </p>
      </div>

      <SocialLoginButtons saveCurrentPath />
      <LocalAuthForm />
    </div>
  );
}

function LoginPopup() {
  const [open] = useState(true);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => setVisible(true));
    } else {
      setVisible(false);
    }
  }, [open]);

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/55 transition-opacity duration-200 ease-in-out ${visible ? "opacity-100" : "opacity-0"}`}
    >
      <LoginCard />
    </div>,
    document.body,
  );
}

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [showPopup, setShowPopup] = useState(true);
  const [redirecting, setRedirecting] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!loading && !user) {
      if (pathname.startsWith("/room/")) {
        setRedirecting(true);
        router.replace(`/login?returnUrl=${encodeURIComponent(pathname)}`);
      } else {
        setShowPopup(true);
      }
    }
    if (!loading && user) {
      const returnUrl = sessionStorage.getItem("returnUrl");
      if (returnUrl) {
        sessionStorage.removeItem("returnUrl");
        router.replace(returnUrl);
      } else {
        setShowPopup(false);
      }
    }
  }, [user, loading, pathname, router]);

  useEffect(() => {
    const onError = (e: Event) => {
      const target = e.target as HTMLElement;
      if (
        target.tagName === "SCRIPT" &&
        (target.getAttribute("src")?.includes("/_next/static/chunks/") ||
          e instanceof ErrorEvent ||
          (e as any)?.message?.includes("chunk"))
      ) {
        localStorage.setItem("jamit_reload", "1");
        window.location.reload();
      }
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      if (
        e.reason?.message?.includes("chunk") ||
        e.reason?.message?.includes("Loading") ||
        e.reason?.message?.includes("import()")
      ) {
        localStorage.setItem("jamit_reload", "1");
        window.location.reload();
      }
    };
    window.addEventListener("error", onError, true);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError, true);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  if (
    pathname === "/" ||
    pathname === "/auth/callback" ||
    pathname === "/login" ||
    pathname === "/social"
  )
    return <>{children}</>;

  if (redirecting) return <>{children}</>;

  return (
    <>
      {children}
      {mounted && !loading && showPopup && <LoginPopup />}
    </>
  );
}
