import type { Metadata } from "next";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  title: "Login",
  description:
    "Sign in to JamIt to create music rooms, listen together with friends, and enjoy millions of songs in real-time sync.",
  openGraph: {
    siteName: "JamIt",
    title: "JamIt — Sign In",
    description:
      "Sign in to start listening together in real-time music rooms.",
    url: `${APP_URL}/login`,
    images: [{ url: "/homebanner.png" }],
  },
  twitter: {
    title: "JamIt — Sign In",
    description:
      "Sign in to start listening together in real-time music rooms.",
    images: ["/XBanner.png"],
  },
};

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
