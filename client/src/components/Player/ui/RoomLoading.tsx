"use client";

import { T } from "@/utils/roomHelpers";
import Image from "next/image";

export function RoomLoading() {
  return (
    <div className="min-h-dvh max-h-dvh h-[100vh] bg-black w-full fixed flex items-center justify-center">
      <div className="flex flex-col w-full justify-center items-center">
        <Image
          width={520}
          height={372}
          src={"/logo/tvlogo.svg"}
          alt={"JamIt"}
          priority
          className={"w-36"}
        />
      </div>
    </div>
  );
}
