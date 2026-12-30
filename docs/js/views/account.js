// Account actions shared by Settings and the home banner.
import { h, formBox, confirmBox, toast } from "../ui.js";
import { changeCredentials, logout, sync } from "../runtime.js";

/** Opens the change-password dialog. Resolves true when the password was changed. */
export async function changePasswordDialog() {
  const v = await formBox({
    title: "تغيير الباسورد",
    fields: [
      { name: "old", label: "الباسورد الحالي", type: "password" },
      { name: "username", label: "اسم الدخول", value: sync.user || "admin", hint: "اتركه كما هو لو مش عايز تغيّره." },
      { name: "password", label: "الباسورد الجديد", type: "password", hint: "6 حروف أو أرقام على الأقل." },
      { name: "again", label: "تأكيد الباسورد الجديد", type: "password" },
    ],
    submit: "تغيير",
    validate: (v) => (!v.old ? "اكتب الباسورد الحالي" : v.password.length < 6 ? "الباسورد الجديد لازم 6 حروف أو أرقام على الأقل" : v.password !== v.again ? "تأكيد الباسورد مش مطابق" : ""),
  });
  if (!v) return false;
  try {
    await changeCredentials({ old: v.old, username: v.username, password: v.password });
    toast("تم تغيير الباسورد. باقي الأجهزة هتطلب دخول من جديد.", "ok");
    return true;
  } catch (e) {
    toast(e.message, "bad");
    return false;
  }
}

/** Banner shown while the password is still the default one. */
export function defaultPasswordBanner(rerender) {
  if (!sync.mustChange) return null;
  return h("div.card.alert", h("h2", "⚠️ غيّر الباسورد"), h("p.s", "لسه شغال بالباسورد الافتراضي (12345678)، وأي حد يعرف اللينك يقدر يجرّبه."), h("div.row.end", h("button.btn.sm", { onclick: async () => { if (await changePasswordDialog()) rerender?.(); } }, "تغيير الباسورد")));
}

export async function logoutDialog(dirty) {
  const msg = dirty > 0 ? `فيه ${dirty} تعديل لسه ما اتبعتش للشيت وهيفضل على الجهاز لحد ما تدخل وتزامن. تسجيل الخروج؟` : "تسجيل الخروج من الجهاز ده؟ البيانات هتفضل على الجهاز.";
  if (await confirmBox(msg, { yes: "خروج", danger: true })) await logout();
}
