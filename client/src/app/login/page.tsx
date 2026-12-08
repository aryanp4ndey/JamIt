"use client";

import { VideoBackground } from "@/components/VideoBackground";
import { LocalAuthForm } from "@/components/LocalAuthForm";
import { SocialLoginButtons } from "@/components/SocialLoginButtons";

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-[#080808] flex items-center justify-center">
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <VideoBackground url={"/login.mp4"} />
      </div>
      <div
        className="w-80 p-5 text-center"
        style={{
          background: "rgba(0,0,0,0.35)",
          backdropFilter: "blur(6px)",
          borderRadius: "24px",
          border: "1px solid rgba(255,255,255,0.3)",
        }}
      >
        <div className="flex flex-col mb-12 gap-1">
          <p className="text-white text-3xl text-left leading-snug">
            Welcome to Jam It
          </p>
          <p className="text-white/60 text-xl text-left font-semibold leading-snug">
            Your favorite song <br /> is waiting{"."}
          </p>
        </div>

        <SocialLoginButtons />
        <LocalAuthForm defaultRedirect="/browse" />
      </div>
    </div>
  );
}
