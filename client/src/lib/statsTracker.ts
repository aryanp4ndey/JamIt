import type { Track } from "@/utils/types";
import { isGuestActive } from "@/lib/guestStorage";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function recordListeningPlay(
  track: Track,
  contextType: "solo" | "room",
  listenedMs?: number,
): Promise<void> {
  if (typeof window === "undefined" || isGuestActive()) return;
  if (!track?.videoId || !track?.name) return;
  const token = localStorage.getItem("jamit_token");
  if (!token) return;

  try {
    await fetch(`${API_URL}/api/stats/play`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        videoId: track.videoId,
        source: track.source || (/^\d+$/.test(track.videoId) ? "jiosaavn" : "youtube"),
        trackName: track.name,
        artistName: track.artists?.map((a) => a.name).join(", ") || "Unknown Artist",
        image: track.image || "",
        durationMs: track.duration_ms || 0,
        listenedMs: listenedMs || track.duration_ms || 180_000,
        contextType,
      }),
    });
  } catch {}
}
