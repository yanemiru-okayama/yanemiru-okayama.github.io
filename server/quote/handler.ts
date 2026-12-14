// ヤネミル岡山：業者ごとの概算を、非公開の単価でサーバー側で計算する。
// このファイルは server/build.py が index.html の計算部分から自動で作る（index.ts を直接いじらない）。
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";

/*__CONSTS__*/
const DOMS: string[] = /*__DOMS__*/;

// deno-lint-ignore no-explicit-any
function yaneCalc(S: any, P: any, REG: any, CT: any, g: string) {
  // deno-lint-ignore no-explicit-any
  const $ = (q: string): any => S.dom[q] || { value: "", checked: false };
  const document = { getElementById: (id: string) => S.dom["#" + id] || {} };
  const { segs, pts, mode, bld, l2, autoFl, bShape, wallType, exWp, roofMat, place } = S;
/*__CALC__*/
  return compute(g);
}

const num = (v: unknown, lo: number, hi: number, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const str = (v: unknown, max: number) => String(v ?? "").slice(0, max);
const pick = (v: unknown, list: string[], d: string) => (list.includes(String(v)) ? String(v) : d);
// 画面から送られてきた建物の情報を、決まった形・範囲に整える（想定外の値は受け付けない）
// deno-lint-ignore no-explicit-any
function clean(x: any) {
  if (!x || typeof x !== "object") throw new Error("bad state");
  // deno-lint-ignore no-explicit-any
  const dom: any = {};
  for (const k of DOMS) { const e = (x.dom || {})[k] || {}; dom[k] = { value: str(e.value, 12), checked: e.checked === true }; }
  dom["#floors"].value = String(Math.round(num(dom["#floors"].value, 1, 20, 2)));
  // deno-lint-ignore no-explicit-any
  const segs = (Array.isArray(x.segs) ? x.segs : []).slice(0, 80).map((s: any) => {
    const pitch = num(s.pitch, 0, 75), ground = num(s.ground, 0, 5000);
    return { pitch, az: num(s.az, 0, 360), ground, area: num(s.area, ground, ground * 4, ground / Math.cos(pitch * Math.PI / 180)), flat: pitch < 5 };
  });
  // deno-lint-ignore no-explicit-any
  const pts = (Array.isArray(x.pts) ? x.pts : []).slice(0, 400).map((p: any) => ({ lat: num(p.lat, 30, 40), lng: num(p.lng, 128, 140) }));
  const bld = x.bld && typeof x.bld === "object" ? { height: num(x.bld.height, 0, 100) } : null;
  const l2 = x.l2 && typeof x.l2 === "object" ? { height: num(x.l2.height, 0, 100), wall: num(x.l2.wall, 0, 20000) } : null;
  return {
    dom, segs, pts, bld, l2,
    mode: pick(x.mode, ["trace", "demo"], "demo"),
    autoFl: x.autoFl == null ? null : Math.round(num(x.autoFl, 1, 20, 2)),
    bShape: pick(x.bShape, ["same", "lower"], "same"),
    wallType: pick(x.wallType, ["siding", "mortar", "unknown"], "siding"),
    exWp: pick(x.exWp, ["ur", "frp", "pvc", "rub", "as", "con", "unknown"], "unknown"),
    roofMat: pick(x.roofMat, ["slate", "metal", "cement", "kawara", "unknown"], "slate"),
    place: str(x.place, 120),
  };
}

// CORS と OPTIONS は withSupabase が処理する。auth: "none" ＝ 誰でも呼べる公開の窓口（単価そのものは返さない）
const json = (o: unknown, status = 200) => Response.json(o, { status });
const GRADES = ["si", "fu", "mu"];

export default {
 fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 200000) return json({ error: "too large" }, 413);
    const b = JSON.parse(raw);
    const db = ctx.supabaseAdmin;
    // 業者の初回登録・パスワードの再設定：運営者が発行した登録コードを確かめて、パスワードを設定する（メールは送らない）
    if (b.action === "register") {
      const email = str(b.email, 200).trim().toLowerCase(), code = str(b.code, 40).replace(/[\s-]/g, "").toUpperCase(), pw = str(b.password, 200);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || code.length < 6) return json({ error: "code" }, 400);
      if (pw.length < 8) return json({ error: "password" }, 400);
      const { data: rows } = await db.from("contractors").select("id,owner,reg_code_hash,reg_fails").ilike("owner_email", email.replace(/([%_\\])/g, "\\$1")).eq("active", true).limit(1);
      const row = rows && rows[0];
      if (!row || !row.reg_code_hash || (row.reg_fails || 0) >= 10) return json({ error: "code" }, 400);
      const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code)))].map((x) => x.toString(16).padStart(2, "0")).join("");
      if (h !== row.reg_code_hash) {
        await db.from("contractors").update({ reg_fails: (row.reg_fails || 0) + 1 }).eq("id", row.id);
        return json({ error: "code" }, 400);
      }
      let uid: string | null = row.owner || null;
      if (uid) { const { error } = await db.auth.admin.updateUserById(uid, { password: pw, email_confirm: true }); if (error) uid = null; }
      if (!uid) {
        const cr = await db.auth.admin.createUser({ email, password: pw, email_confirm: true });
        if (cr.data && cr.data.user) uid = cr.data.user.id;
        else {
          const { data: l } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
          const u = (l?.users || []).find((x: { email?: string }) => (x.email || "").toLowerCase() === email);
          if (!u) return json({ error: "save" }, 500);
          const { error } = await db.auth.admin.updateUserById(u.id, { password: pw, email_confirm: true });
          if (error) return json({ error: "save" }, 500);
          uid = u.id;
        }
      }
      await db.from("contractors").update({ owner: uid, reg_code_hash: null, reg_fails: 0 }).eq("id", row.id);
      return json({ ok: true });
    }
    // サイトの使われ方の記録：段階の名前だけを保存する（住所・名前・連絡先・IPは保存しない）
    if (b.action === "ev") {
      const EVS = ["start", "addr", "addr_ng", "step2", "step3", "result", "demo", "cta", "lead", "line"];
      const ev = String(b.ev ?? "");
      if (!EVS.includes(ev)) return json({ error: "ev" }, 400);
      const { error } = await db.from("events").insert({ ev, c: str(b.c, 40).toLowerCase().replace(/[^a-z0-9-]/g, ""), x: str(b.x, 20).replace(/[^a-z0-9-]/g, ""), m: b.m === "sp" ? "sp" : "pc" });
      return error ? json({ error: "save" }, 500) : json({ ok: true });
    }
    const c = str(b.c, 40).toLowerCase();
    if (!/^[a-z0-9-]{2,40}$/.test(c)) return json({ error: "not found" }, 404);
    const { data: ct } = await db.from("contractors").select("id,name,tel,works,region,show_breakdown,active").eq("id", c).maybeSingle();
    if (!ct || !ct.active) return json({ error: "not found" }, 404);
    if (b.action === "info") return json({ name: ct.name, tel: ct.tel || "", works: ct.works, show_breakdown: ct.show_breakdown });

    const { data: pr } = await db.from("contractor_prices").select("prices").eq("contractor_id", c).maybeSingle();
    // deno-lint-ignore no-explicit-any
    const P: any = { ...DEF };
    for (const [k, v] of Object.entries(pr?.prices || {})) if (k in DEF && typeof v === typeof (DEF as Record<string, unknown>)[k]) P[k] = v;
    const S = clean(b.state);
    const grade = pick(b.grade, GRADES, "si");
    const CT = { region: !!ct.region };
    const r = yaneCalc(S, P, REG_DEF, CT, grade);
    const tots: Record<string, number> = {};
    for (const g of GRADES) tots[g] = Math.round(g === grade ? r.tot : yaneCalc(S, P, REG_DEF, CT, g).tot);
    // deno-lint-ignore no-explicit-any
    const lines = r.L.map((l: any) => ct.show_breakdown ? [l[0], l[1], l[3] || "", l[2], Math.round(l[1] * l[2])] : [l[0], l[3] === "式" ? 1 : l[1], l[3] || ""]);
    const areas = { roofA: r.roofA, wallA: r.wallA, flatA: r.flatA };

    if (b.action === "quote") {
      // deno-lint-ignore no-explicit-any
      const o: any = { tots, lines, ...areas, kawara: r.kawara, show_breakdown: ct.show_breakdown };
      if (ct.show_breakdown) Object.assign(o, { adj: Math.round(r.adj), city: r.city, rf: r.rf, kei: Math.round(r.kei), tax: Math.round(r.tax), keihi: P.keihi });
      return json(o);
    }
    if (b.action === "lead") {
      const contact = str(b.contact, 120).trim();
      if (!contact) return json({ error: "contact" }, 400);
      const since = new Date(Date.now() - 3600e3).toISOString();
      const { count } = await db.from("leads").select("id", { count: "exact", head: true }).eq("contractor_id", c).gte("created_at", since);
      if ((count || 0) >= 30) return json({ error: "busy" }, 429);
      const works = [S.dom["#cWall"].checked && "外壁塗装", S.dom["#cRoof"].checked && r.roofA > 0 && "屋根塗装", S.dom["#cFlat"].checked && r.flatA > 0 && "屋上・ベランダ防水"].filter(Boolean);
      const { error } = await db.from("leads").insert({
        contractor_id: c, name: str(b.name, 80).trim(), contact, address: S.place, message: str(b.message, 1000).trim(), total: Math.round(r.tot),
        summary: { grade, works, ...areas, floors: S.dom["#floors"].value, wallType: S.wallType, exWp: S.exWp, roofMat: S.roofMat, age: S.dom["#qAge"].value, last: S.dom["#qLast"].value, lines: r.L.map((l: unknown[]) => [l[0], l[1], l[3] || "", l[2]]) },
      });
      if (error) return json({ error: "save" }, 500);
      // 相談が来たことを運営者のGmailに知らせる（Google Apps Script 経由）。通知に失敗しても、相談の受付は成功のまま
      const NURL = Deno.env.get("NOTIFY_URL"), NSEC = Deno.env.get("NOTIFY_SECRET");
      if (NURL && NSEC) {
        try {
          const GN: Record<string, string> = { si: "シリコン", fu: "フッ素", mu: "無機" };
          await fetch(NURL, {
            method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000),
            body: JSON.stringify({ secret: NSEC, lead: { contractor: c, contractor_name: ct.name, name: str(b.name, 80).trim(), contact, address: S.place, works: works.join("・"), grade: GN[grade] || grade, total: Math.round(r.tot), message: str(b.message, 1000).trim() } }),
          });
        } catch (_n) { /* 通知だけの失敗 */ }
      }
      return json({ ok: true, total: Math.round(r.tot) });
    }
    return json({ error: "action" }, 400);
  } catch (_e) {
    return json({ error: "bad request" }, 400);
  }
}),
};
