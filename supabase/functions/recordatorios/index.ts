import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const r50 = (n: number) => Math.round(n / 50) * 50;
const EMB: Record<string, number> = { no: 0, embarazo: 300, lactancia: 700 };

// Misma fórmula que la app (index.html)
function ajusteClima(tmax: number | null | undefined, aireLibre: boolean): number {
  if (tmax == null || Number.isNaN(tmax)) return 0;
  const a = tmax < 15 ? -200 : tmax < 25 ? 0 : tmax < 30 ? 300 : tmax < 35 ? 600 : 900;
  return a > 0 && aireLibre ? r50(a * 1.5) : a;
}
function metaDelDia(p: any, dow: number, tmax: number | null, extraHoy = 0): number {
  if (p.limite_medico && p.meta_medica) return p.meta_medica;
  const f = p.edad <= 30 ? 40 : p.edad <= 55 ? 35 : 30;
  const ref = p.sexo === "mujer" ? 2000 : p.sexo === "hombre" ? 2500 : 2250;
  const base = r50((Number(p.peso) * f + ref) / 2 + p.actividad + (EMB[p.embarazo] || 0)) + (p.ajuste || 0);
  const clima = p.clima_modo === "auto" ? ajusteClima(tmax, p.aire_libre) : Number(p.clima) || 0;
  const min = p.entrena ? Number(p.rutina?.[dow]) || 0 : 0;
  const extra = Math.round(min / 30) * (Number(p.intensidad?.[dow]) || 350);
  return Math.max(500, base + clima + extra + extraHoy);
}

const cacheClima = new Map<string, number | null>();
async function tempMax(lat: number, lon: number): Promise<number | null> {
  const k = lat + "," + lon;
  if (cacheClima.has(k)) return cacheClima.get(k)!;
  let t: number | null = null;
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=apparent_temperature_max&timezone=auto&forecast_days=1`);
    const j = await r.json();
    const v = j?.daily?.apparent_temperature_max?.[0];
    t = typeof v === "number" ? v : null;
  } catch (_) { t = null; }
  cacheClima.set(k, t);
  return t;
}

// Hora local, día de la semana y medianoche local (en UTC) para una zona horaria
function local(tz: string, now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(now).map((x) => [x.type, x.value]),
  );
  const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  const offset = asUTC - Math.floor(now.getTime() / 1000) * 1000;
  const midnight = Date.UTC(+parts.year, +parts.month - 1, +parts.day) - offset;
  const dow = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day)).getUTCDay();
  return { hour: +parts.hour + +parts.minute / 60, dow, midnight, ymd: `${parts.year}-${parts.month}-${parts.day}` };
}

const fmt = (n: number) => Math.round(n).toLocaleString("es-AR");

// Días seguidos (hasta ayer) con la meta cumplida
async function rachaDe(sb: any, p: any, tz: string, L: ReturnType<typeof local>): Promise<number> {
  const desde = new Date(L.midnight - 60 * 86400000).toISOString();
  const [{ data: regs }, { data: metas }] = await Promise.all([
    sb.from("registros").select("hidrata,tomado_en").eq("user_id", p.user_id).gte("tomado_en", desde).lt("tomado_en", new Date(L.midnight).toISOString()),
    sb.from("metas_dia").select("dia,meta").eq("user_id", p.user_id).gte("dia", local(tz, new Date(L.midnight - 60 * 86400000)).ymd),
  ]);
  const tot: Record<string, number> = {};
  for (const r of regs || []) { const k = local(tz, new Date(r.tomado_en)).ymd; tot[k] = (tot[k] || 0) + r.hidrata; }
  const md: Record<string, number> = {};
  for (const m of metas || []) md[m.dia] = m.meta;
  let n = 0;
  for (let i = 1; i <= 60; i++) {
    const d = local(tz, new Date(L.midnight - i * 86400000 + 12 * 3600000));
    const v = tot[d.ymd] || 0;
    const m = md[d.ymd] ?? metaDelDia(p, d.dow, null, 0);
    if (v > 0 && v >= m) n++; else break;
  }
  return n;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: cfg, error: cfgErr } = await sb.rpc("config_recordatorios");
  if (cfgErr || !cfg?.vapid_private) return json({ error: "config" }, 500);
  webpush.setVapidDetails("https://benjaminelsk-rgb.github.io/aguaconter/", cfg.vapid_public, cfg.vapid_private);

  async function enviar(userId: string, payload: Record<string, unknown>) {
    const { data: subs } = await sb.from("push_subs").select("id,endpoint,p256dh,auth").eq("user_id", userId);
    let ok = 0;
    for (const s of subs || []) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload),
          { TTL: 3600, urgency: "normal" },
        );
        ok++;
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from("push_subs").delete().eq("id", s.id);
        else console.error("push error", e?.statusCode, e?.body || String(e));
      }
    }
    return { dispositivos: (subs || []).length, enviados: ok };
  }

  // Modo prueba: lo pide la persona desde la app con su sesión
  const cronOk = req.headers.get("x-cron-secret") === cfg.cron_secret;
  if (!cronOk) {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await sb.auth.getUser(token);
    if (!u?.user) return json({ error: "no autorizado" }, 401);
    const r = await enviar(u.user.id, {
      title: "AguaConter",
      body: "Así se van a ver tus recordatorios para tomar agua.",
      tag: "agua-prueba",
    });
    return json(r);
  }

  // Modo automático (cada 15 minutos)
  const now = new Date();
  const { data: perfiles, error } = await sb.from("perfiles").select("*").eq("recordatorios->>on", "true");
  if (error) return json({ error: error.message }, 500);
  let avisos = 0;
  for (const p of perfiles || []) {
    try {
      const rec = p.recordatorios || {};
      const L = local(p.tz || "America/Argentina/Buenos_Aires", now);
      if (L.hour < (rec.desde ?? 8) || L.hour >= (rec.hasta ?? 22)) continue;
      const { data: regs } = await sb.from("registros").select("hidrata,tomado_en")
        .eq("user_id", p.user_id).gte("tomado_en", new Date(L.midnight).toISOString());
      const total = (regs || []).reduce((t, r) => t + r.hidrata, 0);
      const tmax = p.clima_modo === "auto" && p.lat != null && p.lon != null ? await tempMax(Number(p.lat), Number(p.lon)) : null;
      const { data: ents } = await sb.from("entrenos").select("minutos,intensidad").eq("user_id", p.user_id).eq("dia", L.ymd);
      const extraHoy = p.limite_medico && p.meta_medica ? 0 : (ents || []).reduce((t, e) => t + Math.round(e.minutos / 30) * e.intensidad, 0);
      const meta = metaDelDia(p, L.dow, tmax, extraHoy);
      if (total >= meta) continue;
      // Aviso de racha: en la última hora y media del horario, una vez por día
      const fin = rec.hasta ?? 22;
      if (p.aviso_racha !== L.ymd && L.hour >= fin - 1.5) {
        const racha = await rachaDe(sb, p, p.tz || "America/Argentina/Buenos_Aires", L);
        if (racha >= 2) {
          const r = await enviar(p.user_id, {
            title: `No pierdas tu racha de ${racha} días`,
            body: `Te faltan ${fmt(meta - total)} ml para llegar a tu meta de hoy.`,
            tag: "racha",
          });
          await sb.from("perfiles").update({ aviso_racha: L.ymd, ...(r.enviados > 0 ? { ultimo_aviso: now.toISOString() } : {}) }).eq("user_id", p.user_id);
          if (r.enviados > 0) { avisos++; continue; }
        } else {
          await sb.from("perfiles").update({ aviso_racha: L.ymd }).eq("user_id", p.user_id);
        }
      }
      const ultimoTrago = Math.max(0, ...(regs || []).map((r) => new Date(r.tomado_en).getTime()));
      const ultimoAviso = p.ultimo_aviso ? new Date(p.ultimo_aviso).getTime() : 0;
      const inicio = L.midnight + (rec.desde ?? 8) * 3600000;
      const base = Math.max(ultimoTrago, ultimoAviso, inicio);
      if (now.getTime() - base < (rec.cada ?? 2) * 3600000 - 60000) continue;
      const r = await enviar(p.user_id, {
        title: tmax != null && tmax >= 30 ? "Hace calor: tomá agua" : "Hora de tomar agua",
        body: `Llevás ${fmt(total)} de ${fmt(meta)} ml. Te faltan ${fmt(meta - total)} ml.`,
        tag: "agua",
      });
      if (r.enviados > 0) {
        avisos++;
        await sb.from("perfiles").update({ ultimo_aviso: now.toISOString() }).eq("user_id", p.user_id);
      }
    } catch (e) {
      console.error("perfil", p.user_id, String(e));
    }
  }
  return json({ revisados: (perfiles || []).length, avisos });
});
