// Local stand-in for the deployed Apps Script web app, for browser tests and demos.
//   node tests/fake-server.mjs   ->  logs in as admin / 12345678 and listens on :8787 (POST = doPost of Code.gs)
import { createServer } from "node:http";
import { createGas } from "./gas-mock.js";
import { freshStore } from "./helpers.js";
import { AppsScriptApi } from "../docs/js/appsscript.js";
import { runSync } from "../docs/js/sync.js";
import * as ops from "../docs/js/ops.js";

const gas = createGas();
gas.ctx.setup();

// sample data: three saints, one feast in two days, three people waiting for the first saint
const s = freshStore();
const a = ops.createSaint(s, { name: "مارجرجس" });
ops.createSaint(s, { name: "الأنبا أنطونيوس" });
ops.createSaint(s, { name: "السيدة العذراء" });
const d = new Date();
d.setDate(d.getDate() + 2);
ops.saveFeast(s, { saintId: a.id, calendar: "gregorian", month: d.getMonth() + 1, day: d.getDate(), label: "استشهاد" });
for (const [name, qty] of [["بيتر اسامة", 2], ["مريم جرجس", 1], ["يوسف", 1]]) ops.addReservation(s, a.id, ops.createPerson(s, { name, phone: name === "مريم جرجس" ? "0100" : "" }).id, qty);
await runSync(s, new AppsScriptApi("x", async () => gas.login(), gas.fetchFn));

createServer((req, res) => {
  const cors = { "access-control-allow-origin": "*" };
  if (req.method !== "POST") return res.writeHead(200, cors).end(JSON.stringify({ ok: true }));
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => res.writeHead(200, { ...cors, "content-type": "application/json" }).end(gas.ctx.doPost({ postData: { contents: body } }).text));
}).listen(8787, () => console.log("READY admin / 12345678"));
