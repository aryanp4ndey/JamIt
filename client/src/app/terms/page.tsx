"use client";

import Link from "next/link";

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#080808] text-white flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-3xl">
        <Link
          href="/"
          className="text-white/60 hover:text-white transition-all duration-300 text-sm mb-8 inline-block"
        >
          ← Back to home
        </Link>
        <h1 className="text-4xl font-bold mb-8">Terms of Service</h1>
        <div className="space-y-6 text-white/80 leading-relaxed">
          <h2 className="text-xl font-semibold text-white mt-8">
            1. Acceptance of Terms
          </h2>
          <p>
            By accessing or using JamIt (the &quot;Service&quot;), you
            agree to be bound by these Terms of Service. If you do not agree, do
            not use the Service.
          </p>

          <h2 className="text-xl font-semibold text-white mt-8">
            2. Nature of Service
          </h2>
          <p>
            JamIt is a non-commercial educational project (originally based on
            blu3) providing a real-time collaborative music listening experience
            by interfacing with publicly available third-party APIs. The Service
            is provided &quot;as-is&quot; for personal and educational use only.
          </p>

          <h2 className="text-xl font-semibold text-white mt-8">
            3. No Content Ownership
          </h2>
          <p>
            All music, audio streams, lyrics, album art, and metadata accessible
            through this Service belong to their respective rights holders,
            including but not limited to JioSaavn, YouTube/Google, music
            artists, record labels, and publishers. JamIt does not host, store,
            redistribute, or claim ownership of any copyrighted content. All
            audio is streamed in real time from third-party sources.
          </p>

          <h2 className="text-xl font-semibold text-white mt-8">
            4. Third-Party Services
          </h2>
          <p>
            This Service interfaces with JioSaavn CDN (unofficial/public
            endpoints), YouTube iFrame API, and ytmusic-api.js (unofficial
            YouTube Music metadata wrapper). Your use of these services is
            subject to their respective terms. JamIt is not affiliated with,
            endorsed by, or connected to JioSaavn, YouTube, Google, or any music
            label.
          </p>

          <h2 className="text-xl font-semibold text-white mt-8">
            5. Account and Authentication
          </h2>
          <p>
            Certain features (room creation, playlists) require signing in. You
            are responsible for maintaining the security of your account.
          </p>

          <h2 className="text-xl font-semibold text-white mt-8">
            6. Limitation of Liability
          </h2>
          <p>
            The Service is provided &quot;as is&quot; and &quot;as
            available&quot; without warranties of any kind, express or implied.
            The project maintainers shall not be liable for any damages,
            losses, or claims arising from your use or inability to use the
            Service, including but not limited to third-party API availability
            issues, audio streaming interruptions, or data loss.
          </p>

          <h2 className="text-xl font-semibold text-white mt-8">
            7. Takedown Policy
          </h2>
          <p>
            If you are a rights holder and believe your intellectual property
            has been used in a way that constitutes infringement, please open an
            issue on the JamIt repository so the content can be addressed
            promptly.
          </p>

          <h2 className="text-xl font-semibold text-white mt-8">
            8. Prohibited Use
          </h2>
          <p>
            You agree not to use this Service for any commercial purpose, scrape
            or redistribute audio streams or metadata, bypass authentication or
            rate limits, use the Service for any unlawful purpose, or interfere
            with the operation of the Service or third-party APIs.
          </p>

          <h2 className="text-xl font-semibold text-white mt-8">
            9. Changes to Terms
          </h2>
          <p>
            These Terms may be updated at any time without prior notice.
            Continued use after changes constitutes acceptance of the updated
            terms.
          </p>

          <h2 className="text-xl font-semibold text-white mt-8">10. Attribution</h2>
          <p>
            JamIt is built upon the open-source{" "}
            <a
              href="https://github.com/bluwwi/blu3"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4 text-white/80 hover:text-white transition-all duration-300"
            >
              blu3
            </a>{" "}
            project by Heet Vavadiya.
          </p>

          <p className="mt-8 text-white/50 text-sm">Last updated: July 2026</p>
        </div>
      </div>
    </div>
  );
}
