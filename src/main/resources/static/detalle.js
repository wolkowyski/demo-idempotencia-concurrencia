// El cartel con lo que se comprobó y el detalle de la petición elegida.
import { esEspera, vencioElLock } from "./api.js";
import { $, conCodigo, crear, simbolo } from "./dom.js";
import { actual, corrida, nombreDe, t } from "./estado.js";
import { claseDe } from "./guion.js";

const SQL = {
  clave: "INSERT INTO idempotency_records … ON CONFLICT (clave) DO NOTHING",
  conductor: "SELECT id FROM conductores … FOR UPDATE",
  verificar: "SELECT EXISTS (SELECT 1 FROM reservas …)",
  crear: "INSERT INTO reservas …",
  guardar: "UPDATE idempotency_records SET respuesta = …",
};
const PASOS_CORREGIDA = ["clave", "conductor", "verificar", "pausa", "crear", "guardar"];
const PASOS_INGENUA = ["verificar", "pausa", "crear"];

export function dibujarCartel() {
  const resultado = corrida()?.resultado;
  const cartel = $("cartel");
  cartel.hidden = !resultado?.pruebas;
  if (cartel.hidden) return;
  const { tipo, pruebas, datos, error } = resultado;
  const textos = error ? t.error : tipo === "falla" ? t.falla : t.casos[actual];
  const relato = error ? textos.relato(error) : tipo === "falla" ? textos.relato : textos.relato(datos, nombreDe);
  cartel.className = tipo;
  cartel.replaceChildren(crear("div", {},
    crear("h3", {}, typeof textos.cartel === "function" ? textos.cartel(datos) : textos.cartel),
    crear("p", {}, ...conCodigo(relato)),
    crear("ul", {}, ...pruebas.map((x) => crear("li", { class: x.ok ? undefined : "mal" }, simbolo(x.ok ? "bien" : "mal"),
      crear("span", {}, t.pruebas[x.texto](...x.valores), !x.ok && x.esperado !== undefined && ` ${t.esperado(x.esperado)}`))))));
}

function finalDe(p) {
  if (p.status === 201) return p.replay ? "replay" : p.ruta.includes("ingenuo") ? "ingenua" : "creada";
  if (vencioElLock(p)) return "vencido";
  if (p.status === 400) return "antes";
  return p.status in t.recorrido.final ? p.status : "error";
}

export function dibujarDetalle() {
  const p = corrida()?.elegida;
  $("detalle").hidden = !p;
  if (!p) return;
  $("recorrido-titulo").textContent = t.recorrido.titulo(nombreDe(p.quien));
  const ingenua = p.ruta.includes("ingenuo");
  const hechos = new Map(p.pasos.map((paso) => [paso.nombre, paso]));
  const sinHacer = p.status === 201 ? t.recorrido.noHizoFalta : t.recorrido.noLlego;
  const final = () => crear("p", { class: `final ${claseDe(p)}` }, t.recorrido.final[finalDe(p)]);
  const pasos = (ingenua ? PASOS_INGENUA : PASOS_CORREGIDA).map((nombre) => {
    const hecho = hechos.get(nombre);
    const espero = hecho && esEspera(hecho);
    const ultimo = nombre === p.pasos.at(-1)?.nombre;
    const ms = hecho && (hecho.ms < 10 ? hecho.ms.toFixed(1) : Math.round(hecho.ms));
    return crear("li", { class: [!hecho && "no-llego", espero && "espero", ultimo && "ultimo"].filter(Boolean).join(" ") },
      crear("div", { class: "paso" }, crear("b", {}, t.recorrido.pasos[nombre]),
        crear("span", {}, !hecho ? sinHacer : espero ? t.recorrido.espero(ms) : t.recorrido.tardo(ms))),
      SQL[nombre] !== undefined && crear("code", {}, ingenua ? SQL[nombre].replace("reservas", "reservas_ingenuas") : SQL[nombre]),
      ultimo && final());
  });
  if (p.pasos.length === 0) pasos.unshift(crear("li", { class: "ultimo" }, final()));
  $("recorrido").replaceChildren(...pasos);

  $("pedido").replaceChildren(crear("b", {}, "POST"), ` ${rutaDe(p)}\n`,
    ...Object.entries(p.headers).flatMap(([nombre, valor]) => cabecera(nombre, valor)), `\n${JSON.stringify(p.body, null, 2)}`);
  $("respuesta").replaceChildren(...(p.status === 0 ? [p.cuerpo] : [
    crear("strong", { class: claseDe(p) }, `HTTP ${p.status}`), "\n",
    ...cabecera("Content-Type", p.tipo),
    ...(p.status === 201 ? cabecera("Idempotent-Replayed", String(p.replay)) : []),
    ...(p.serverTiming ? cabecera("Server-Timing", p.serverTiming) : []),
    `\n${jsonLegible(p.cuerpo)}`,
  ]));
  $("copiar").textContent = t.copiar;
}

const cabecera = (nombre, valor) => [crear("b", {}, nombre), ": ", crear("i", {}, valor), "\n"];

const rutaDe = (p) => p.ruta + (p.ventanaMs === undefined ? "" : `?ventanaMs=${p.ventanaMs}`);

function jsonLegible(texto) {
  try { return JSON.stringify(JSON.parse(texto), null, 2); } catch { return texto; }
}

export async function copiarComoCurl() {
  const p = corrida()?.elegida;
  if (!p) return;
  const cabeceras = Object.entries(p.headers).map(([nombre, valor]) => ` -H '${nombre}: ${valor}'`).join("");
  const cuerpo = JSON.stringify(p.body).replaceAll("'", "'\\''");
  await navigator.clipboard.writeText(`curl -i -X POST '${location.origin}${rutaDe(p)}'${cabeceras} -d '${cuerpo}'`);
  $("copiar").textContent = t.copiado;
}
