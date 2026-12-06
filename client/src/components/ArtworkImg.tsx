"use client";

import { useEffect, useState } from "react";
import { getArtworkSrc } from "@/utils/artwork";

interface ArtworkImgProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> {
  src?: string | null;
  videoId?: string | null;
  fallbackSrc?: string;
  fallback?: React.ReactNode;
}

/**
 * Renders track artwork through the cached proxy with automatic fallback and
 * state reset whenever the track/src changes.
 */
export function ArtworkImg({
  src,
  videoId,
  fallbackSrc,
  fallback = null,
  alt = "",
  ...rest
}: ArtworkImgProps) {
  const primarySrc = getArtworkSrc(src, videoId);
  const directYtFallback =
    videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)
      ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
      : undefined;

  const [step, setStep] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    setStep(0);
  }, [primarySrc, fallbackSrc, directYtFallback]);

  const resolvedSrc =
    step === 0
      ? primarySrc || directYtFallback || fallbackSrc
      : step === 1
        ? (directYtFallback && directYtFallback !== primarySrc ? directYtFallback : fallbackSrc)
        : undefined;

  if (!resolvedSrc) {
    return <>{fallback}</>;
  }

  return (
    <img
      {...rest}
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        setStep((prev) => {
          if (prev === 0 && (directYtFallback || fallbackSrc)) return 1;
          return 2;
        });
      }}
    />
  );
}
