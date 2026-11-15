import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "@/app/settings/page";
import UserMenu from "@/components/UserMenu";
import { templatesApi, workoutPreferencesApi } from "@/lib/api";
const push = vi.hoisted(()=>vi.fn());
vi.mock("next/navigation",()=>({useRouter:()=>({push})}));
vi.mock("@/lib/auth-client",()=>({useSession:()=>({data:{user:{id:"a",name:"Tester",email:"test@example.invalid"}},isPending:false}),signOut:vi.fn()}));
vi.mock("@/lib/i18n",()=>({useI18n:()=>({locale:"zh-TW",setLocale:vi.fn()})}));
describe("帳號設定",()=>{
  beforeEach(()=>{
    vi.spyOn(workoutPreferencesApi,"get").mockResolvedValue({defaultRestSeconds:120,defaultTemplateId:null});
    vi.spyOn(workoutPreferencesApi,"save").mockImplementation(async p=>p);
    vi.spyOn(templatesApi,"list").mockResolvedValue([{id:"t",name:"腿部",description:null,muscleGroup:null,isFavorite:false,useCount:0,lastUsedAt:null,createdAt:null,deletedAt:null}]);
  });
  afterEach(()=>{cleanup();vi.restoreAllMocks();});
  it("修改不自動寫入，明確儲存成功後重新掛載仍讀到相同偏好",async()=>{
    const view=render(<SettingsPage/>);
    const rest=await screen.findByLabelText("預設休息時間");
    await waitFor(()=>expect(rest).toHaveValue("120"));
    fireEvent.change(rest,{target:{value:"180"}});
    fireEvent.change(screen.getByLabelText("預設訓練模板"),{target:{value:"t"}});
    expect(workoutPreferencesApi.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"儲存設定"}));
    await screen.findByRole("status");
    expect(workoutPreferencesApi.save).toHaveBeenCalledWith({defaultRestSeconds:180,defaultTemplateId:"t"});
    view.unmount();
    vi.mocked(workoutPreferencesApi.get).mockResolvedValue({defaultRestSeconds:180,defaultTemplateId:"t"});
    render(<SettingsPage/>);
    await waitFor(()=>expect(screen.getByLabelText("預設休息時間")).toHaveValue("180"));
    expect(screen.getByLabelText("預設訓練模板")).toHaveValue("t");
  });
  it("讀取失敗不能儲存缺省，重試成功後才允許儲存",async()=>{
    vi.mocked(workoutPreferencesApi.get).mockRejectedValueOnce(new Error("offline"));
    render(<SettingsPage/>);
    await screen.findByRole("alert");
    expect(screen.getByRole("button",{name:"儲存設定"})).toBeDisabled();
    fireEvent.click(screen.getByRole("button",{name:"重新載入"}));
    await waitFor(()=>expect(screen.getByRole("button",{name:"儲存設定"})).toBeEnabled());
  });
  it("儲存失敗顯示錯誤並保留表單供重試",async()=>{
    vi.mocked(workoutPreferencesApi.save).mockRejectedValueOnce(new Error("offline"));
    render(<SettingsPage/>);
    await waitFor(()=>expect(screen.getByRole("button",{name:"儲存設定"})).toBeEnabled());
    fireEvent.change(screen.getByLabelText("預設休息時間"),{target:{value:"60"}});
    fireEvent.click(screen.getByRole("button",{name:"儲存設定"}));
    await screen.findByRole("alert");
    expect(screen.getByLabelText("預設休息時間")).toHaveValue("60");
    fireEvent.click(screen.getByRole("button",{name:"儲存設定"}));
    await screen.findByRole("status");
  });
  it("使用者選單提供設定入口",()=>{
    render(<UserMenu/>);
    fireEvent.click(screen.getAllByRole("button")[0]);
    fireEvent.click(screen.getByRole("button",{name:"訓練設定"}));
    expect(push).toHaveBeenCalledWith("/settings");
  });
});
