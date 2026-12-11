"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/hooks/useAuth";
import Link from "next/link";
import { BarChart3, Clock3, Disc3, Flame, Loader2, User } from "lucide-react";
import { ArtworkImg } from "@/components/ArtworkImg";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface StatsSummary {
  isGuest?: boolean;
  totals: {
    totalPlays: number;
    totalMinutes: number;
    uniqueTracks: number;
    streakDays: number;
  };
  topArtists: Array<{ artistName: string; plays: number; minutes: number }>;
  topTracks: Array<{
    videoId: string;
    trackName: string;
    artistName: string;
    image: string;
    plays: number;
  }>;
}

interface ProfileProps {
  size?: "sm" | "md" | "lg" | "xl" | "2xl";
}

export function Profile({ size = "sm" }: ProfileProps) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [tab, setTab] = useState<"account" | "stats">("account");
  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => setVisible(true));
    } else {
      setVisible(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open || tab !== "stats" || !user || user.isGuest) return;
    const token = localStorage.getItem("jamit_token");
    if (!token) return;
    setLoadingStats(true);
    fetch(`${API_URL}/api/stats/summary`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setStats(data);
      })
      .catch(() => {})
      .finally(() => setLoadingStats(false));
  }, [open, tab, user]);

  if (!user) return null;

  const sizeClasses = {
    sm: "w-7 h-7 text-xs",
    md: "w-9 h-9 text-sm",
    lg: "w-10 h-10 md:w-11 md:h-11 text-base",
    xl: "w-16 h-16 text-lg",
    "2xl": "w-24 h-24 text-xl",
  };

  const containerClass = sizeClasses[size] || sizeClasses.sm;

  const close = () => {
    setVisible(false);
    setTimeout(() => {
      setOpen(false);
      setTab("account");
    }, 200);
  };

  const handleLogout = () => {
    close();
    setTimeout(() => logout(), 200);
  };

  return (
    <div className="flex">
      <button
        onClick={() => setOpen(true)}
        className={`${containerClass} cursor-pointer`}
        aria-label="Open profile menu"
      >
        {user.avatar ? (
          <img
            src={user.avatar}
            alt=""
            className={`${containerClass} rounded-full border border-zinc-700 object-cover hover:border-zinc-500 transition-colors`}
            onError={(e) => { e.currentTarget.style.display = "none"; }}
          />
        ) : (
          <div
            className={`${containerClass} rounded-full bg-zinc-700 border border-zinc-600 flex items-center justify-center text-[10px] font-bold text-white uppercase`}
          >
            {user.name?.[0] || "U"}
          </div>
        )}
      </button>

      {open &&
        createPortal(
          <div
            className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm transition-opacity duration-200 ease-in-out ${visible ? "opacity-100" : "opacity-0"}`}
            onClick={close}
          >
            <div
              className="w-full max-w-sm p-5 text-center border border-white/20 bg-black/75 backdrop-blur-2xl rounded-[24px] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Tabs */}
              <div className="flex items-center gap-1 bg-white/10 p-1 rounded-xl mb-5">
                <button
                  type="button"
                  onClick={() => setTab("account")}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    tab === "account"
                      ? "bg-white text-black"
                      : "text-white/70 hover:text-white"
                  }`}
                >
                  <User size={13} />
                  <span>Account</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab("stats")}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    tab === "stats"
                      ? "bg-white text-black"
                      : "text-white/70 hover:text-white"
                  }`}
                >
                  <BarChart3 size={13} />
                  <span>Listening Stats</span>
                </button>
              </div>

              {tab === "account" ? (
                <>
                  {user.avatar ? (
                    <img
                      src={user.avatar}
                      alt=""
                      className="w-28 h-28 rounded-full border-2 border-white/20 object-cover mx-auto mb-3"
                      onError={(e) => { e.currentTarget.style.display = "none"; }}
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-zinc-700 border-2 border-white/20 flex items-center justify-center text-xl font-bold text-white uppercase mx-auto mb-3">
                      {user.name?.[0] || "U"}
                    </div>
                  )}

                  <p className="text-white text-lg font-semibold leading-snug">
                    {user.name}
                  </p>
                  <p className="text-white/60 text-sm mt-0.5 mb-6">
                    {user.isGuest ? "Guest • Browser-only session" : user.email}
                  </p>

                  {user.isGuest && (
                    <Link
                      href="/login"
                      onClick={close}
                      className="block w-full rounded-lg py-2 mb-2 text-white text-sm font-semibold transition-all duration-300 bg-[#334EAC] hover:bg-[#3f5ec9]"
                    >
                      Sign in with Google / Discord
                    </Link>
                  )}

                  <button
                    onClick={handleLogout}
                    className="block w-full rounded-lg py-2 mb-2 text-white text-sm font-semibold transition-all duration-300 cursor-pointer bg-[#c0392b] hover:bg-[#a93226]"
                  >
                    Log out
                  </button>
                </>
              ) : user.isGuest ? (
                <div className="py-6 space-y-3">
                  <BarChart3 size={28} className="mx-auto text-white/40" />
                  <p className="text-sm font-semibold text-white">
                    Cross-Device Listening Recap
                  </p>
                  <p className="text-xs text-white/55 leading-relaxed">
                    Sign in with Google or Discord to unlock synced play history, top artists, and daily listening streaks across devices.
                  </p>
                  <Link
                    href="/login"
                    onClick={close}
                    className="block w-full rounded-lg py-2 text-black text-xs font-bold bg-blue-100 hover:bg-blue-200 transition-colors"
                  >
                    Sign in to Sync Stats
                  </Link>
                </div>
              ) : loadingStats ? (
                <div className="py-12 flex flex-col items-center gap-2 text-xs text-white/60">
                  <Loader2 size={20} className="animate-spin text-white" />
                  <span>Loading your listening recap...</span>
                </div>
              ) : !stats || stats.totals.totalPlays === 0 ? (
                <div className="py-10 space-y-2 text-center">
                  <Disc3 size={26} className="mx-auto text-white/35" />
                  <p className="text-sm font-medium text-white">
                    No plays recorded yet
                  </p>
                  <p className="text-xs text-white/50">
                    Listen to songs solo or in a Jam Room to build your stats.
                  </p>
                </div>
              ) : (
                <div className="space-y-4 text-left max-h-[60vh] overflow-y-auto pr-1">
                  {/* KPI Grid */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-white/[0.06] border border-white/10 p-2.5">
                      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-white/50">
                        <Disc3 size={11} />
                        <span>Plays</span>
                      </div>
                      <p className="text-lg font-bold text-white mt-0.5 tabular-nums">
                        {stats.totals.totalPlays}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/[0.06] border border-white/10 p-2.5">
                      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-white/50">
                        <Clock3 size={11} />
                        <span>Minutes</span>
                      </div>
                      <p className="text-lg font-bold text-white mt-0.5 tabular-nums">
                        {stats.totals.totalMinutes}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/[0.06] border border-white/10 p-2.5">
                      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-white/50">
                        <Flame size={11} />
                        <span>Streak</span>
                      </div>
                      <p className="text-lg font-bold text-white mt-0.5 tabular-nums">
                        {stats.totals.streakDays}d
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/[0.06] border border-white/10 p-2.5">
                      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-white/50">
                        <BarChart3 size={11} />
                        <span>Unique Songs</span>
                      </div>
                      <p className="text-lg font-bold text-white mt-0.5 tabular-nums">
                        {stats.totals.uniqueTracks}
                      </p>
                    </div>
                  </div>

                  {/* Top Artists */}
                  {stats.topArtists.length > 0 && (
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50 mb-1.5">
                        Top Artists
                      </p>
                      <div className="space-y-1">
                        {stats.topArtists.slice(0, 4).map((a, idx) => (
                          <div
                            key={`${a.artistName}-${idx}`}
                            className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white/[0.04] text-xs"
                          >
                            <span className="font-medium text-white truncate">
                              {idx + 1}. {a.artistName}
                            </span>
                            <span className="text-[11px] text-white/55 shrink-0 ml-2 tabular-nums">
                              {a.plays} {a.plays === 1 ? "play" : "plays"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Top Tracks */}
                  {stats.topTracks.length > 0 && (
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50 mb-1.5">
                        Top Tracks
                      </p>
                      <div className="space-y-1.5">
                        {stats.topTracks.slice(0, 4).map((t) => (
                          <div
                            key={t.videoId}
                            className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg bg-white/[0.04]"
                          >
                            <div className="w-8 h-8 rounded-md overflow-hidden bg-white/10 shrink-0">
                              <ArtworkImg
                                src={t.image}
                                videoId={t.videoId}
                                fallbackSrc="/queue/pfp.jpg"
                                alt={t.trackName}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-white truncate">
                                {t.trackName}
                              </p>
                              <p className="text-[10px] text-white/50 truncate">
                                {t.artistName}
                              </p>
                            </div>
                            <span className="text-[11px] font-semibold text-blue-100 shrink-0 tabular-nums">
                              {t.plays}×
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                onClick={close}
                className="mt-4 block w-full rounded-lg py-2 text-[#1a1a1a] text-sm font-medium transition-all duration-300 cursor-pointer bg-white hover:bg-[#e8e8e8]"
              >
                Close
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
