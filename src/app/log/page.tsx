"use client";

import { Suspense, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import WorkoutLogger from "@/components/WorkoutLogger";
import WorkoutComplete from "@/components/WorkoutComplete";
import TemplateSelector from "@/components/TemplateSelector";
import { useWorkout } from "@/contexts/WorkoutContext";
import { useSearchParams, useRouter } from "next/navigation";
import { useSession } from "@/lib/auth-client";
import { useTranslation } from "@/lib/i18n";

function LogPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const templateId = searchParams.get("template")?.trim() || null;
  const [selectorOpen, setSelectorOpen] = useState(true);
  const {
    isRestored,
    isResolvingWorkout,
    templateLoadError,
    isWorkoutActive,
    startTime,
    completedSummary,
    startWorkout,
    clearCompletedSummary,
  } = useWorkout();
  const { t } = useTranslation();

  useEffect(() => {
    if (!isRestored) return;
    if (completedSummary) return;
    if (!isWorkoutActive || !startTime) {
      startWorkout(templateId ?? undefined);
    }
  }, [isRestored, templateId]); // eslint-disable-line react-hooks/exhaustive-deps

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

  if (!isRestored || isResolvingWorkout) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-gray-400">{t("common.loading")}</div>
      </div>
    );
  }

  if (!isWorkoutActive) {
    return (
      <>
        <TemplateSelector
          open={selectorOpen}
          onOpenChange={setSelectorOpen}
          keepOpenOnSelect
          onSelectTemplate={(selectedTemplateId) =>
            startWorkout(selectedTemplateId)
          }
          onStartEmpty={() => startWorkout(null)}
          templateUnavailable={templateLoadError}
        />
        {!selectorOpen && (
          <div className="flex min-h-screen items-center justify-center bg-[#f2f2f7] p-5">
            <Button
              onClick={() => setSelectorOpen(true)}
              className="rounded-2xl border-[3px] border-b-[6px] border-[#58CC02] bg-white px-6 py-5 font-bold text-[#2d7f06] hover:bg-[#f5fff0]"
            >
              {t("templates.openSelector")}
            </Button>
          </div>
        )}
      </>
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
