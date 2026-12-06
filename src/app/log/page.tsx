"use client";

import { Suspense, useEffect } from "react";
import WorkoutLogger from "@/components/WorkoutLogger";
import WorkoutComplete from "@/components/WorkoutComplete";
import { useWorkout } from "@/contexts/WorkoutContext";
import { useSearchParams, useRouter } from "next/navigation";
import { useSession } from "@/lib/auth-client";

function LogPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const templateId = searchParams.get("template");
  const {
    isRestored,
    isWorkoutActive,
    startTime,
    completedSummary,
    startWorkout,
    clearCompletedSummary,
  } = useWorkout();

  // Open a workout after restore. A workout that has already started is left
  // alone; an unstarted one is only replaced when an explicit template or a
  // pending dashboard start asks for it (startWorkout ignores a bare re-open).
  useEffect(() => {
    if (!isRestored) return;
    if (completedSummary) return;
    if (!isWorkoutActive || !startTime) {
      startWorkout(templateId ?? undefined);
    }
  }, [isRestored]); // eslint-disable-line react-hooks/exhaustive-deps

  if (completedSummary) {
    return (
      <WorkoutComplete
        summary={completedSummary}
        onDone={() => {
          clearCompletedSummary();
          router.push("/");
        }}
      />
    );
  }

  if (!isWorkoutActive) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-gray-400">Starting workout...</div>
      </div>
    );
  }

  return <WorkoutLogger />;
}

export default function LogPage() {
  const router = useRouter();
  const { data: session, isPending } = useSession();

  useEffect(() => {
    if (!isPending && !session) {
      router.replace("/");
    }
  }, [isPending, router, session]);

  return (
    <Suspense fallback={<div className="min-h-screen bg-white flex items-center justify-center">Loading...</div>}>
      {isPending || !session ? (
        <div className="min-h-screen bg-white flex items-center justify-center text-gray-400">
          Checking sign-in...
        </div>
      ) : (
        <LogPageContent />
      )}
    </Suspense>
  );
}
