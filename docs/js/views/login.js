// Login page: shown until the server accepts a username and password (the session is kept on the device afterwards).
import { h } from "../ui.js";
import { login, serverUrl, sync, syncNow } from "../runtime.js";

export default function loginView({ onDone }) {
  const err = h("div.error", { role: "alert" });
  const user = h("input", { type: "text", name: "username", autocomplete: "username", autocapitalize: "off", autocorrect: "off", spellcheck: "false", placeholder: "اسم الدخول", dir: "ltr" });
  const pass = h("input", { type: "password", name: "password", autocomplete: "current-password", placeholder: "الباسورد", dir: "ltr" });
  const btn = h("button.btn.block", { type: "submit" }, "دخول");
  if (!serverUrl()) err.textContent = "لينك السيرفر مش متحدد. حطه في docs/config.js وارفع التعديل.";
  else if (sync.error) err.textContent = sync.error;

  const form = h(
    "form.login-card",
    {
      onsubmit: async (e) => {
        e.preventDefault();
        err.textContent = "";
        btn.disabled = true;
        btn.textContent = "جاري الدخول…";
        try {
          await login(user.value, pass.value);
          onDone?.();
          syncNow({ force: true });
        } catch (ex) {
          err.textContent = ex.message;
          pass.value = "";
          pass.focus();
        } finally {
          btn.disabled = false;
          btn.textContent = "دخول";
        }
      },
    },
    h("div.login-logo", h("img", { src: "icons/icon-192.png", alt: "", width: 84, height: 84 })),
    h("h1", "تطييب أجساد القديسين"),
    h("p.s", "سجّل الدخول للمتابعة"),
    h("label.field", h("span", "اسم الدخول"), user),
    h("label.field", h("span", "الباسورد"), pass),
    err,
    btn,
  );
  setTimeout(() => user.focus(), 50);
  return form;
}
