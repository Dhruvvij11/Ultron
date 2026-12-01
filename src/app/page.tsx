import { Suspense } from "react";
import { UltronConsole } from "@/components/UltronConsole";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#030407] text-xs font-mono tracking-[0.25em] text-cyan-300">
          INITIALIZING ULTRON CORE...
        </div>
      }
    >
      <UltronConsole />
    </Suspense>
  );
}
