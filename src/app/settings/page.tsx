"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/lib/auth-client";
import { useI18n } from "@/lib/i18n";
import { templatesApi, workoutPreferencesApi, type WorkoutPreferences, type WorkoutTemplate } from "@/lib/api";

export default function SettingsPage() {
  const { data: session, isPending } = useSession();
  const { locale } = useI18n();
  const isZh = locale === "zh-TW";
  const userId = session?.user.id;
  const [preferences, setPreferences] = useState<WorkoutPreferences>({ defaultRestSeconds: 90, defaultTemplateId: null });
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoadedUserId(null);
    setError(false);
    setSaved(false);
    if (!userId) return;
    void Promise.all([workoutPreferencesApi.get(), templatesApi.list()])
      .then(([defaults, available]) => {
        if (cancelled) return;
        setPreferences(defaults);
        setTemplates(available);
        setLoadedUserId(userId);
      })
      .catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [userId, retry]);

  const ready = !!userId && loadedUserId === userId;
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    setError(false);
    setSaved(false);
    try {
      await workoutPreferencesApi.save(preferences);
      setSaved(true);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  if (isPending) return <p className="p-6">{isZh ? "載入中…" : "Loading…"}</p>;
  if (!session) return <main className="mx-auto max-w-lg p-6"><h1 className="text-4xl font-black">{isZh ? "訓練設定" : "Workout settings"}</h1><p className="mt-4">{isZh ? "請先登入以管理帳號預設。" : "Sign in to manage your account defaults."}</p><Link href="/">{isZh ? "返回首頁" : "Home"}</Link></main>;

  const fieldClass = "mt-2 w-full rounded-xl border-[3px] border-[#E5E5E5] bg-white p-3 font-bold disabled:opacity-50";
  return <main className="mx-auto max-w-lg px-5 py-8">
    <Link href="/" className="font-bold text-[#1CB0F6]">{isZh ? "← 返回首頁" : "← Home"}</Link>
    <h1 className="mt-5 text-4xl font-black text-[#2D3648]">{isZh ? "訓練設定" : "Workout settings"}</h1>
    <p className="mt-3 text-[#6f6f78]">{isZh ? "儲存到你的帳號，下次登入仍可使用。只套用到新訓練，不會更動進行中的訓練；當次選擇優先。" : "Saved to your account across sign-ins. Applies to new workouts only; your choices for the current workout take priority."}</p>
    <form onSubmit={save} className="mt-6 space-y-5 rounded-2xl border-[3px] border-b-[6px] border-[#E5E5E5] bg-white p-5">
      <label className="block font-bold" htmlFor="default-rest">{isZh ? "預設休息時間" : "Default rest time"}
        <select id="default-rest" className={fieldClass} disabled={!ready || saving} value={preferences.defaultRestSeconds} onChange={event => {setSaved(false);setPreferences({...preferences, defaultRestSeconds:Number(event.target.value)});}}>
          {[30,60,90,120,180].map(seconds => <option key={seconds} value={seconds}>{seconds} {isZh ? "秒" : "seconds"}</option>)}
        </select>
      </label>
      <label className="block font-bold" htmlFor="default-template">{isZh ? "預設訓練模板" : "Default workout template"}
        <select id="default-template" className={fieldClass} disabled={!ready || saving} value={preferences.defaultTemplateId ?? ""} onChange={event => {setSaved(false);setPreferences({...preferences,defaultTemplateId:event.target.value || null});}}>
          <option value="">{isZh ? "空白訓練" : "Blank workout"}</option>
          {templates.map(template=><option key={template.id} value={template.id}>{template.name}</option>)}
        </select>
      </label>
      <p className="text-sm text-[#6f6f78]">{isZh ? "模板決定先做哪些動作及順序。只有按下儲存，才會更新帳號預設。" : "The template sets your starting exercises and their order. Account defaults change only when you save."}</p>
      {error && <div role="alert" className="text-red-600">{isZh ? "設定讀取或儲存失敗，請重試。" : "Could not load or save settings. Please retry."}<button type="button" disabled={saving} className="ml-2 underline" onClick={()=>setRetry(value=>value+1)}>{isZh ? "重新載入" : "Reload"}</button></div>}
      {saved && <p role="status" className="font-bold text-[#46A302]">{isZh ? "已儲存帳號預設。" : "Account defaults saved."}</p>}
      <button type="submit" disabled={!ready || saving} className="w-full rounded-xl border-[3px] border-b-[6px] border-[#46A302] bg-[#58CC02] px-4 py-3 font-black text-white disabled:opacity-50 active:translate-y-1 active:border-b-[3px]">{saving ? (isZh ? "儲存中…" : "Saving…") : (isZh ? "儲存設定" : "Save settings")}</button>
    </form>
  </main>;
}
