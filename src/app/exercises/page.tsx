"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ArrowLeft, Dumbbell, Search, Plus, Eye } from "lucide-react";
import { exercisesApi, type Exercise } from "@/lib/api";
import { useRouter } from "next/navigation";
import ExerciseImageDialog from "@/components/ExerciseImageDialog";
import { useTranslation, useI18n } from "@/lib/i18n";
import { useWorkout } from "@/contexts/WorkoutContext";
import { useSession } from "@/lib/auth-client";

const TYPE_OPTIONS = [
  { value: "Strength", zh: "力量", en: "Strength" },
  { value: "Cardio", zh: "有氧", en: "Cardio" },
  { value: "Flexibility", zh: "柔韌", en: "Flexibility" },
  { value: "Other", zh: "其他", en: "Other" },
] as const;

const MUSCLE_OPTIONS = [
  { value: "Chest", zh: "胸", en: "Chest" },
  { value: "Back", zh: "背", en: "Back" },
  { value: "Legs", zh: "腿", en: "Legs" },
  { value: "Shoulders", zh: "肩", en: "Shoulders" },
  { value: "Arms", zh: "手臂", en: "Arms" },
  { value: "Core", zh: "核心", en: "Core" },
  { value: "Full Body", zh: "全身", en: "Full Body" },
  { value: "Other", zh: "其他", en: "Other" },
] as const;

export default function ExercisesPage() {
  const router = useRouter();
  const { t } = useTranslation();
  const { locale } = useI18n();
  const { data: session, isPending } = useSession();
  const isZh = locale === "zh-TW";
  const workout = useWorkout({ optional: true });
  const [anonymousExercises, setAnonymousExercises] = useState<Exercise[]>([]);
  const [anonymousLoading, setAnonymousLoading] = useState(true);
  const loadAnonymousCatalog = !isPending && !session && !workout;
  useEffect(() => {
    if (!loadAnonymousCatalog) return;
    let cancelled = false;
    exercisesApi.list()
      .then((data) => {
        if (!cancelled) setAnonymousExercises(data);
      })
      .catch(console.error)
      .finally(() => {
        if (!cancelled) setAnonymousLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadAnonymousCatalog]);
  const exercises = workout?.exercises ?? anonymousExercises;
  const loading = workout?.isExercisesLoading ?? (isPending || anonymousLoading);
  const [searchQuery, setSearchQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newExercise, setNewExercise] = useState({ name: "", type: "Strength", muscleGroup: "Other" });
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [imageDialog, setImageDialog] = useState<{
    open: boolean;
    name: string;
    muscleGroup: string | null;
    gifUrl: string | null;
    imageUrl: string | null;
  }>({ open: false, name: "", muscleGroup: null, gifUrl: null, imageUrl: null });

  const filteredExercises = exercises.filter(
    (e) =>
      e.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (e.nameZh || "").includes(searchQuery) ||
      (e.muscleGroup || "").toLowerCase().includes(searchQuery.toLowerCase())
  );

  const groupedExercises = filteredExercises.reduce(
    (acc, exercise) => {
      const group = exercise.muscleGroup || "Other";
      if (!acc[group]) acc[group] = [];
      acc[group].push(exercise);
      return acc;
    },
    {} as Record<string, Exercise[]>
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-gray-400">Loading...</div>
      </div>
    );
  }

  const handleCreateExercise = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newExercise.name.trim();
    if (!name) {
      setCreateError(isZh ? "請輸入動作名稱" : "Please enter an exercise name");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      await exercisesApi.create({
        name,
        type: newExercise.type,
        muscle_group: newExercise.muscleGroup,
      });
      if (workout) {
        await workout.reloadExercises();
      } else {
        setAnonymousExercises(await exercisesApi.list());
      }
      setNewExercise({ name: "", type: "Strength", muscleGroup: "Other" });
      setCreateOpen(false);
    } catch (error) {
      setCreateError(
        error instanceof Error && error.message
          ? error.message
          : isZh ? "新增失敗，請稍後再試" : "Failed to add exercise, please try again"
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F7F7]">
      {/* Header */}
      <div className="bg-white border-b sticky top-0 z-10">
        <div className="max-w-2xl mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="sm" onClick={() => router.push("/")}>
              <ArrowLeft className="h-4 w-4 mr-1" />
              {t("common.back")}
            </Button>
            <h1 className="font-bold text-lg text-[#2D3648]">{t("exercises.title")}</h1>
            <div className="w-16" />
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-4">
        {/* Search */}
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#AFAFAF]" />
          <Input
            placeholder={t("workout.searchExercises")}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 border-2 border-[#E5E5E5] focus:border-[#58CC02]"
          />
        </div>

        {/* Exercise Groups */}
        {Object.entries(groupedExercises).map(([group, groupExercises]) => (
          <Card key={group} className="bg-white border-2 border-[#E5E5E5] mb-4">
            <CardHeader className="pb-2">
              <CardTitle className="text-[#2D3648] text-lg">{group}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {groupExercises.map((exercise) => (
                  <div
                    key={exercise.id}
                    className="flex items-center gap-3 p-3 rounded-lg bg-[#F7F7F7]"
                  >
                    {exercise.imageUrl || exercise.gifUrl ? (
                      <img
                        src={exercise.imageUrl || exercise.gifUrl || ""}
                        alt={exercise.name}
                        className="w-12 h-12 rounded-lg object-cover bg-white"
                      />
                    ) : (
                      <Dumbbell className="h-5 w-5 text-[#58CC02] shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-[#2D3648] truncate">
                        {isZh && exercise.nameZh ? exercise.nameZh : exercise.name}
                      </p>
                      {isZh && exercise.nameZh && (
                        <p className="text-xs text-[#AFAFAF] truncate">{exercise.name}</p>
                      )}
                      <p className="text-xs text-[#AFAFAF]">{exercise.type}</p>
                    </div>
                    <button
                      onClick={() =>
                        setImageDialog({
                          open: true,
                          name: isZh && exercise.nameZh ? exercise.nameZh : exercise.name,
                          muscleGroup: exercise.muscleGroup,
                          gifUrl: exercise.gifUrl,
                          imageUrl: exercise.imageUrl,
                        })
                      }
                      className="p-2 rounded-md hover:bg-[#E8F5E9] text-[#AFAFAF] hover:text-[#58CC02] transition-colors"
                      title="查看動作"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}

        {/* Exercise Image Dialog */}
        <ExerciseImageDialog
          open={imageDialog.open}
          onOpenChange={(open) => setImageDialog((prev) => ({ ...prev, open }))}
          exerciseName={imageDialog.name}
          muscleGroup={imageDialog.muscleGroup}
          gifUrl={imageDialog.gifUrl}
          imageUrl={imageDialog.imageUrl}
        />

        {/* Custom exercises require a signed-in user */}
        {session && (
          <Button
            className="w-full bg-[#1CB0F6] hover:bg-[#0A9AD6] text-white py-6"
            onClick={() => {
              setCreateError(null);
              setCreateOpen(true);
            }}
          >
            <Plus className="h-5 w-5 mr-2" />
            {t("exercises.addCustom")}
          </Button>
        )}

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <form onSubmit={handleCreateExercise} className="space-y-4">
              <DialogHeader>
                <DialogTitle>{t("exercises.addCustom")}</DialogTitle>
                <DialogDescription>
                  {isZh ? "只有你看得到自訂動作。名稱需與其他動作不同。" : "Custom exercises are only visible to you. Names must be unique."}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-1">
                <label className="text-sm font-medium" htmlFor="custom-exercise-name">
                  {isZh ? "動作名稱" : "Exercise name"}
                </label>
                <Input
                  id="custom-exercise-name"
                  value={newExercise.name}
                  maxLength={60}
                  autoFocus
                  onChange={(e) => setNewExercise((prev) => ({ ...prev, name: e.target.value }))}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-sm font-medium" htmlFor="custom-exercise-type">
                    {isZh ? "類型" : "Type"}
                  </label>
                  <select
                    id="custom-exercise-type"
                    className="h-9 w-full rounded-md border bg-white px-3 text-sm"
                    value={newExercise.type}
                    onChange={(e) => setNewExercise((prev) => ({ ...prev, type: e.target.value }))}
                  >
                    {TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {isZh ? option.zh : option.en}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium" htmlFor="custom-exercise-muscle">
                    {isZh ? "部位" : "Muscle group"}
                  </label>
                  <select
                    id="custom-exercise-muscle"
                    className="h-9 w-full rounded-md border bg-white px-3 text-sm"
                    value={newExercise.muscleGroup}
                    onChange={(e) => setNewExercise((prev) => ({ ...prev, muscleGroup: e.target.value }))}
                  >
                    {MUSCLE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {isZh ? option.zh : option.en}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {createError && <p className="text-sm text-red-600" role="alert">{createError}</p>}

              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)} disabled={creating}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" disabled={creating} className="bg-[#58CC02] hover:bg-[#46A302] text-white">
                  {creating ? (isZh ? "儲存中..." : "Saving...") : (isZh ? "儲存" : "Save")}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
