"use client";

import { useState } from "react";

/**
 * Token image from CoinGecko when one was returned. Falls back to the first letter of the
 * symbol when there is no image or it fails to load. No image is ever made up.
 */
export function TokenAvatar({ symbol, imageUrl, size = 32 }: { symbol: string | null | undefined; imageUrl?: string | null; size?: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const letter = (symbol || "?").replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase() || "?";
  const showImage = Boolean(imageUrl) && failed !== imageUrl;
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-elevated font-semibold text-ink"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      aria-hidden="true"
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl as string}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onError={() => setFailed(imageUrl ?? null)}
        />
      ) : (
        letter
      )}
    </span>
  );
}
