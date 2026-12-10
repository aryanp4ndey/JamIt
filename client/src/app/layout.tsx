import type { Metadata, Viewport } from "next";
import "./globals.css";
import { PlaylistsProvider } from "@/hooks/usePlaylists";
import { ServiceWorkerRegistrar } from "@/components/ServiceWorkerRegistrar";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default: "JamIt — Listen Together in Real-Time Music Rooms",
    template: "%s | JamIt",
  },
  description:
    "JamIt is a real-time collaborative music listening platform. Create music rooms, listen together with friends, discover new songs, and share the vibe. Free, no ads, cross-platform.",
  keywords: [
    "jamit",
    "jamit music",
    "listen together",
    "music rooms",
    "listen with friends",
    "sync music",
    "real-time music",
    "collaborative playlist",
    "jiosaavn",
    "youtube music",
    "party music",
    "group listening",
  ],
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  alternates: {
    canonical: APP_URL,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "JamIt",
  },
  other: {
    "mobile-web-app-capable": "yes",
    "google-site-verification": "",
  },
  openGraph: {
    title: "JamIt — Listen Together in Real-Time Music Rooms",
    description:
      "Create music rooms and listen together with friends in real-time. Free, no ads, cross-platform.",
    url: APP_URL,
    siteName: "JamIt",
    images: [{ url: "/homebanner.png" }],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "JamIt — Listen Together in Real-Time Music Rooms",
    description:
      "Create music rooms and listen together with friends in real-time. Free, no ads, cross-platform.",
    images: ["/XBanner.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`milano  text-black h-full antialiased`} suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <link rel="icon" href="/publiclogo.svg" type="image/svg+xml" />
        <link rel="canonical" href={APP_URL} />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content="black-translucent"
        />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="theme-color" content="#000000" />
        <meta name="application-name" content="JamIt" />
      </head>
      <body className="min-h-full flex flex-col">
        <PlaylistsProvider>{children}</PlaylistsProvider>
        <ServiceWorkerRegistrar />
        <script
          dangerouslySetInnerHTML={{
            __html: `console.log("%cJamIt — Listen Together", "font-size:24px;font-weight:600;color:#93C5FD;padding:4px 8px;");`,
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebSite",
              name: "JamIt",
              url: APP_URL,
              description:
                "Real-time collaborative music listening platform. Create music rooms and listen together with friends.",
              applicationCategory: "MusicApplication",
              operatingSystem: "Web",
              offers: { "@type": "Offer", price: "0" },
              author: {
                "@type": "Organization",
                name: "JamIt",
                url: APP_URL,
              },
            }),
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebApplication",
              name: "JamIt",
              url: APP_URL,
              description:
                "Create real-time collaborative music rooms. Listen together with friends, discover new songs, and share the vibe.",
              applicationCategory: "Multimedia",
              operatingSystem: "All",
              browserRequirements: "Requires JavaScript",
              offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
            }),
          }}
        />
      </body>
    </html>
  );
}
