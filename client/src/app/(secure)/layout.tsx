import { AuthGate } from "@/components/LoginPopup";
import { GlobalPlayerProvider } from "@/hooks/useGlobalPlayer";
import { GlobalMiniPlayer } from "@/components/GlobalMiniPlayer";

export default function SecureLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGate>
      <GlobalPlayerProvider>
        {children}
        <GlobalMiniPlayer />
      </GlobalPlayerProvider>
    </AuthGate>
  );
}
