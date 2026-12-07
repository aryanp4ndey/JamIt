"use client";

import Image from "next/image";
import Link from "next/link";

export function RoomFooter() {
  return (
    <div className="h-full hidden sm:flex justify-between items-center px-4 sm:h-[9%] border border-white/10 w-full sm:w-[90%] lg:w-[75%] xl:w-[60%] 2xl:w-[60%] rounded-xl py-2 bg-white/10">
      <Image
        alt="JamIt"
        src={"/logo/quote.svg"}
        width={880}
        height={250}
        className="h-full w-fit"
      />

      <div className="h-full flex font-semibold items-center gap-3 text-sm text-white/75">
        <Link
          href="/browse"
          className="hover:text-white transition-colors"
        >
          Browse Rooms
        </Link>
      </div>
    </div>
  );
}
