// Tiny DOM helpers: hyperscript `h`, toast, dialogs and form dialogs. No framework.

/** h("div.card", {onclick}, child, ...) -> HTMLElement. Strings/numbers become text, falsy children are skipped. */
export function h(spec, props, ...kids) {
  const [tag, ...classes] = spec.split(".");
  const el = document.createElement(tag || "div");
  if (classes.length) el.className = classes.join(" ");
  if (props !== null && props !== undefined && props !== false && (typeof props !== "object" || props instanceof Node || Array.isArray(props))) {
    kids.unshift(props);
    props = null;
  }
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === false || v == null) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "class") el.className += (el.className ? " " : "") + v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k === "value" || k === "checked" || k === "disabled" || k === "selected") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  append(el, kids);
  return el;
}

function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

/** Replaces all children of `el`. */
export function mount(el, ...kids) {
  el.replaceChildren();
  append(el, kids);
}

let toastTimer;
/** Short message at the bottom of the screen. */
export function toast(msg, kind = "") {
  let t = document.getElementById("toast");
  if (!t) {
    t = h("div", { role: "status", "aria-live": "polite" });
    t.id = "toast";
    document.body.append(t);
  }
  t.className = "toast show " + kind;
  t.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = "toast " + kind), 2600);
}

/** Opens a modal <dialog> with a sheet-style layout; resolves when closed. `build(close)` returns the content. */
export function modal(build, { title = "" } = {}) {
  return new Promise((resolve) => {
    const dlg = h("dialog.sheet");
    const close = (value) => {
      dlg.close();
      dlg.remove();
      resolve(value);
    };
    mount(dlg, h("div.sheet-head", h("h2", title), h("button.icon-btn", { type: "button", "aria-label": "إغلاق", onclick: () => close(undefined) }, "✕")), h("div.sheet-body", build(close)));
    dlg.addEventListener("cancel", (e) => {
      e.preventDefault();
      close(undefined);
    });
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) close(undefined);
    });
    document.body.append(dlg);
    dlg.showModal();
  });
}

/** Yes/no question. Resolves true / false. */
export function confirmBox(message, { yes = "تأكيد", danger = false, title = "تأكيد" } = {}) {
  return modal(
    (close) => [h("p.msg", message), h("div.row.end", h("button.btn.ghost", { type: "button", onclick: () => close(false) }, "إلغاء"), h("button.btn" + (danger ? ".danger" : ""), { type: "button", onclick: () => close(true) }, yes))],
    { title },
  ).then((v) => v === true);
}

/**
 * Form in a modal. fields: [{name, label, type: text|number|tel|textarea|select|checkbox, value, options:[{value,label}], hint, placeholder, list}]
 * `validate(values)` returns an error string (shown in the form) or "". Resolves with the values, or null if cancelled.
 */
export function formBox({ title, fields, submit = "حفظ", validate, extra }) {
  return modal(
    (close) => {
      const err = h("div.error", { role: "alert" });
      const inputs = {};
      const form = h(
        "form",
        {
          onsubmit: (e) => {
            e.preventDefault();
            const v = {};
            for (const f of fields) {
              const el = inputs[f.name];
              v[f.name] = f.type === "checkbox" ? el.checked : f.type === "number" ? (el.value === "" ? NaN : Number(el.value)) : el.value;
            }
            const msg = validate?.(v) ?? "";
            if (msg) {
              err.textContent = msg;
              return;
            }
            close(v);
          },
        },
        fields.map((f) => {
          let el;
          if (f.type === "textarea") el = h("textarea", { rows: 3, value: f.value ?? "", placeholder: f.placeholder });
          else if (f.type === "select") el = h("select", f.options.map((o) => h("option", { value: o.value, selected: String(o.value) === String(f.value) }, o.label)));
          else if (f.type === "checkbox") el = h("input", { type: "checkbox", checked: !!f.value });
          else el = h("input", { type: f.type ?? "text", value: f.value ?? "", placeholder: f.placeholder, inputmode: f.type === "number" ? "numeric" : undefined, list: f.list, autocomplete: "off", min: f.min, max: f.max });
          inputs[f.name] = el;
          return h("label.field" + (f.type === "checkbox" ? ".check" : ""), f.type === "checkbox" ? [el, h("span", f.label)] : [h("span", f.label), el], f.hint && h("small", f.hint));
        }),
        extra,
        err,
        h("div.row.end", h("button.btn.ghost", { type: "button", onclick: () => close(null) }, "إلغاء"), h("button.btn", { type: "submit" }, submit)),
      );
      setTimeout(() => form.querySelector("input:not([type=checkbox]),textarea,select")?.focus(), 50);
      return form;
    },
    { title },
  ).then((v) => v ?? null);
}

/** Triggers a browser download of text content. */
export function download(filename, text, type = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
