import { Hono } from "hono";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { listeningHistory } from "../db/schema.js";
import { requireAuth, type AuthEnv } from "../lib/requireAuth.js";

const statsRoute = new Hono<AuthEnv>();

statsRoute.use("*", requireAuth);

function computeStreakDays(dates: Array<Date | string>): number {
  if (dates.length === 0) return 0;
  const dayKeys = new Set<string>();
  for (const d of dates) {
    const dt = d instanceof Date ? d : new Date(d);
    if (!Number.isNaN(dt.getTime())) {
      dayKeys.add(dt.toISOString().slice(0, 10));
    }
  }
  if (dayKeys.size === 0) return 0;

  const today = new Date();
  let cursor = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const todayKey = cursor.toISOString().slice(0, 10);

  if (!dayKeys.has(todayKey)) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    if (!dayKeys.has(cursor.toISOString().slice(0, 10))) {
      return 0;
    }
  }

  let streak = 0;
  while (dayKeys.has(cursor.toISOString().slice(0, 10))) {
    streak++;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

statsRoute.post("/play", async (c) => {
  if (c.get("isGuest")) {
    return c.json({ logged: false, guest: true });
  }

  const userId = c.get("userId");
  const body = await c.req.json().catch(() => ({}));

  const videoId = typeof body.videoId === "string" ? body.videoId.trim().slice(0, 64) : "";
  const trackName = typeof body.trackName === "string" ? body.trackName.trim().slice(0, 200) : "";
  if (!videoId || !trackName) {
    return c.json({ error: "videoId and trackName are required" }, 400);
  }

  const artistName =
    typeof body.artistName === "string" && body.artistName.trim()
      ? body.artistName.trim().slice(0, 200)
      : "Unknown Artist";
  const source =
    body.source === "jiosaavn" || body.source === "youtube"
      ? body.source
      : /^\d+$/.test(videoId)
        ? "jiosaavn"
        : "youtube";
  const image = typeof body.image === "string" ? body.image.slice(0, 500) : "";
  const rawDuration = Number(body.durationMs ?? 0);
  const durationMs = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.min(Math.round(rawDuration), 3_600_000) : 0;
  const rawListened = Number(body.listenedMs ?? durationMs ?? 180_000);
  const listenedMs =
    Number.isFinite(rawListened) && rawListened > 0
      ? Math.min(Math.round(rawListened), 3_600_000)
      : durationMs > 0
        ? durationMs
        : 180_000;
  const contextType = body.contextType === "room" ? "room" : "solo";

  try {
    await db.insert(listeningHistory).values({
      userId,
      videoId,
      source,
      trackName,
      artistName,
      image,
      durationMs,
      listenedMs,
      contextType,
    });
    return c.json({ logged: true }, 201);
  } catch (err) {
    console.error("[stats] Failed to record play:", err);
    return c.json({ error: "Failed to log play" }, 500);
  }
});

statsRoute.get("/summary", async (c) => {
  if (c.get("isGuest")) {
    return c.json({
      isGuest: true,
      totals: { totalPlays: 0, totalMinutes: 0, uniqueTracks: 0, streakDays: 0 },
      topArtists: [],
      topTracks: [],
      recentPlays: [],
    });
  }

  const userId = c.get("userId");

  try {
    const [totalsRows, topArtists, topTracks, recentPlays, streakDates] = await Promise.all([
      db
        .select({
          totalPlays: sql<number>`count(*)::int`,
          totalMs: sql<number>`coalesce(sum(${listeningHistory.listenedMs}), 0)::bigint`,
          uniqueTracks: sql<number>`count(distinct ${listeningHistory.videoId})::int`,
        })
        .from(listeningHistory)
        .where(eq(listeningHistory.userId, userId)),

      db
        .select({
          artistName: listeningHistory.artistName,
          plays: sql<number>`count(*)::int`,
          minutes: sql<number>`round(coalesce(sum(${listeningHistory.listenedMs}), 0) / 60000.0)::int`,
        })
        .from(listeningHistory)
        .where(eq(listeningHistory.userId, userId))
        .groupBy(listeningHistory.artistName)
        .orderBy(sql`count(*) desc`)
        .limit(5),

      db
        .select({
          videoId: listeningHistory.videoId,
          source: sql<string>`max(${listeningHistory.source})`,
          trackName: sql<string>`max(${listeningHistory.trackName})`,
          artistName: sql<string>`max(${listeningHistory.artistName})`,
          image: sql<string>`max(${listeningHistory.image})`,
          plays: sql<number>`count(*)::int`,
        })
        .from(listeningHistory)
        .where(eq(listeningHistory.userId, userId))
        .groupBy(listeningHistory.videoId)
        .orderBy(sql`count(*) desc`)
        .limit(5),

      db
        .select({
          id: listeningHistory.id,
          videoId: listeningHistory.videoId,
          source: listeningHistory.source,
          trackName: listeningHistory.trackName,
          artistName: listeningHistory.artistName,
          image: listeningHistory.image,
          durationMs: listeningHistory.durationMs,
          contextType: listeningHistory.contextType,
          playedAt: listeningHistory.playedAt,
        })
        .from(listeningHistory)
        .where(eq(listeningHistory.userId, userId))
        .orderBy(desc(listeningHistory.playedAt))
        .limit(20),

      db
        .select({ playedAt: listeningHistory.playedAt })
        .from(listeningHistory)
        .where(eq(listeningHistory.userId, userId))
        .orderBy(desc(listeningHistory.playedAt))
        .limit(120),
    ]);

    const t = totalsRows[0];
    const totalMinutes = Math.round(Number(t?.totalMs ?? 0) / 60_000);

    return c.json({
      isGuest: false,
      totals: {
        totalPlays: Number(t?.totalPlays ?? 0),
        totalMinutes,
        uniqueTracks: Number(t?.uniqueTracks ?? 0),
        streakDays: computeStreakDays(streakDates.map((d) => d.playedAt)),
      },
      topArtists,
      topTracks,
      recentPlays,
    });
  } catch (err) {
    console.error("[stats] Failed to fetch summary:", err);
    return c.json({ error: "Failed to load listening stats" }, 500);
  }
});

export default statsRoute;
