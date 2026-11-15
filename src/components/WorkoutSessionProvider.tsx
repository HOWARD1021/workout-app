"use client";

import type { ReactNode } from "react";
import { useSession } from "@/lib/auth-client";
import { WorkoutProvider } from "@/contexts/WorkoutContext";

// Keep one workout session alive across client-side page navigation.
export default function WorkoutSessionProvider({ children }: { children: ReactNode }) {
  const { data: session } = useSession();

  if (!session) return <>{children}</>;

  return (
    <WorkoutProvider key={session.user.id} userId={session.user.id}>
      {children}
    </WorkoutProvider>
  );
}
