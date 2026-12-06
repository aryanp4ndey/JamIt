import type { Metadata } from "next";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  title: "Browse Rooms",
  description:
    "Browse and join active music rooms on JamIt. Discover what your friends are listening to, create your own room, and enjoy real-time synced music together.",
  openGraph: {
    siteName: "JamIt",
    title: "JamIt — Browse Rooms",
    description:
      "Browse active music rooms, join friends, and listen together in real-time. Free, no ads, cross-platform.",
    url: `${APP_URL}/browse`,
    images: [{ url: "/homebanner.png" }],
  },
  twitter: {
    title: "JamIt — Browse Rooms",
    description:
      "Browse active music rooms, join friends, and listen together in real-time.",
    images: ["/XBanner.png"],
  },
};

export default function BrowseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
