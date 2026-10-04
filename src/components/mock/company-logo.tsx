"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Company logo with a letter-tile fallback. Seeded logo URLs point at
 * Clearbit, which may not resolve — a broken image falls back to the
 * company's initial instead of a broken-image icon.
 */
export function CompanyLogo({
  name,
  logoUrl,
  className,
}: {
  name: string;
  logoUrl: string | null | undefined;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!logoUrl || failed) {
    return (
      <span
        aria-hidden
        className={cn(
          "bg-primary-container text-on-primary-container grid h-6 w-6 shrink-0 place-items-center rounded-md text-[11px] font-semibold",
          className,
        )}
      >
        {name[0]?.toUpperCase()}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- remote logos, tiny, no next/image domain config
    <img
      src={logoUrl}
      alt=""
      onError={() => setFailed(true)}
      className={cn(
        "h-6 w-6 shrink-0 rounded-md bg-white object-contain p-0.5",
        className,
      )}
    />
  );
}
