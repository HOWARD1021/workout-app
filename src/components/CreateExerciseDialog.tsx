"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { exercisesApi, type Exercise } from "@/lib/api";
import { useTranslation, useI18n } from "@/lib/i18n";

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

interface CreateExerciseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-fills the name field each time the dialog opens. */
  initialName?: string;
  /** Called with the saved exercise once the API call succeeds. */
  onCreated: (exercise: Exercise) => void | Promise<void>;
}

export default function CreateExerciseDialog({
  open,
  onOpenChange,
  initialName = "",
  onCreated,
}: CreateExerciseDialogProps) {
  const { t } = useTranslation();
  const { locale } = useI18n();
  const isZh = locale === "zh-TW";
  const [form, setForm] = useState({ name: "", type: "Strength", muscleGroup: "Other" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    // Reset the form every time the dialog opens.
    setForm({ name: initialName, type: "Strength", muscleGroup: "Other" });
    setError(null);
  }, [open, initialName]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const name = form.name.trim();
    if (!name) {
      setError(isZh ? "請輸入動作名稱" : "Please enter an exercise name");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await exercisesApi.create({
        name,
        type: form.type,
        muscle_group: form.muscleGroup,
      });
      await onCreated(created);
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : isZh ? "新增失敗，請稍後再試" : "Failed to add exercise, please try again"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t("exercises.addCustom")}</DialogTitle>
            <DialogDescription>
              {isZh
                ? "只有你看得到自訂動作。名稱需與其他動作不同。"
                : "Custom exercises are only visible to you. Names must be unique."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1">
            <label className="text-sm font-medium" htmlFor="custom-exercise-name">
              {isZh ? "動作名稱" : "Exercise name"}
            </label>
            <Input
              id="custom-exercise-name"
              value={form.name}
              maxLength={60}
              autoFocus
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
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
                value={form.type}
                onChange={(e) => setForm((prev) => ({ ...prev, type: e.target.value }))}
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
                value={form.muscleGroup}
                onChange={(e) => setForm((prev) => ({ ...prev, muscleGroup: e.target.value }))}
              >
                {MUSCLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {isZh ? option.zh : option.en}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <p className="text-sm text-red-600" role="alert">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={saving} className="bg-[#58CC02] hover:bg-[#46A302] text-white">
              {saving ? (isZh ? "儲存中..." : "Saving...") : (isZh ? "儲存" : "Save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
