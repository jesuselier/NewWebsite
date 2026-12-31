"use client";

import Image from "next/image";
import { useState } from "react";

// A coin logo, from our own files.
// If it fails, it removes itself so the monogram behind it shows instead of
// a broken image. next/image re-fires errors that happen before hydration.
export default function CoinLogo({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <Image
      src={src}
      alt=""
      width={34}
      height={34}
      unoptimized
      onError={() => setFailed(true)}
    />
  );
}
