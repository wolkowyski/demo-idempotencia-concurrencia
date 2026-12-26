// La línea de tiempo: un carril por petición, con lo que trabajó y lo que esperó, a escala.
import { esEspera, msEsperando, tramos } from "./api.js";
import { dibujarDetalle } from "./detalle.js";
import { $, crear } from "./dom.js";
import { caso, corrida, nombreDe, t } from "./estado.js";
import { claseDe } from "./guion.js";

const carriles = new Map();                   // petición → sus elementos

export const hayCarriles = () => carriles.size > 0;

function tituloDelError(p) {
  try { return JSON.parse(p.cuerpo).title ?? ""; } catch { return ""; }
}

function textoDeLlegada(p) {
  if (p.enCurso) return [t.llegada.enCurso];
  if (p.status === 0) return [crear("b", {}, t.llegada.sinRespuesta)];
  const que = p.status === 201 ? (p.replay ? t.llegada.replay : t.llegada.creada) : tituloDelError(p);
  const total = Math.round(p.fin - p.envio);
  const espero = msEsperando(p);
  return [crear("b", {}, String(p.status)), ` ${que}`, crear("small", {}, espero ? t.llegada.espero(espero, total) : t.llegada.ms(total))];
}

export function agregarCarril(p) {
  const via = crear("span", { class: "via" });
  const llegada = crear("span", { class: "llegada" });
  const carril = crear("button", { type: "button", class: "carril", onclick: () => elegirPeticion(p) },
    crear("span", { class: "quien" }, nombreDe(p.quien)), via, llegada);
  carriles.set(p, { carril, via, llegada });
  $("ahora").before(carril);
  terminarCarril(p);
}

/** Lo que cambia una sola vez, cuando llega la respuesta. */
export function terminarCarril(p) {
  const { carril, via, llegada } = carriles.get(p);
  llegada.replaceChildren(...textoDeLlegada(p));
  carril.disabled = p.enCurso;
  carril.setAttribute("aria-pressed", p === corrida().elegida);
  if (p.enCurso) {
    via.replaceChildren(crear("span", { class: "en-curso" }));
    return;
  }
  carril.classList.add(claseDe(p));
  via.replaceChildren(crear("span", { class: "cola" }),
    ...tramos(p).map((tramo) => crear("span", { class: tramo.espera ? "espera" : "trabajo" })),
    crear("span", { class: "fin" }));
}

const escalaDeCarriles = () => {
  const { peticiones, inicio } = corrida();
  const ahora = performance.now();
  return Math.max(40, ...peticiones.map((p) => (p.enCurso ? ahora : p.fin) - inicio)) * 1.03;
};

/** Ubica todo según la escala, que crece mientras haya peticiones en curso. */
export function ubicarCarriles() {
  const { peticiones, inicio } = corrida();
  const ahora = performance.now();
  const total = escalaDeCarriles();
  const poner = (e, desde, ms) => {
    e.style.left = `${((desde - inicio) / total) * 100}%`;
    if (ms !== undefined) e.style.width = `${(Math.max(ms, 0) / total) * 100}%`;
  };
  for (const p of peticiones) {
    const partes = [...carriles.get(p).via.children];
    if (p.enCurso) { poner(partes[0], p.t0, ahora - p.t0); continue; }
    poner(partes.shift(), p.t0, p.envio - p.t0);
    poner(partes.pop(), p.fin);
    let desde = p.envio;
    tramos(p).forEach(({ ms }, i) => { poner(partes[i], desde, ms); desde += ms; });
  }
  dibujarEje(total);
  if (peticiones.some((p) => p.enCurso)) requestAnimationFrame(() => carriles.size && ubicarCarriles());
}

function dibujarEje(total) {
  const eje = crear("div");
  $("eje").replaceChildren(eje);
  const entran = Math.max(1, Math.floor(eje.clientWidth / 90));
  const paso = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((ms) => total / ms <= entran) ?? 10000;
  for (let ms = 0; ms < total * 0.97; ms += paso) {
    eje.append(crear("span", { style: `left:${(ms / total) * 100}%` }, `${ms} ms`));
  }
}

/** La raya que une la línea de tiempo con la escena. */
export function marcarAhora({ guion, ms }) {
  const via = carriles.values().next().value?.via;
  $("ahora").hidden = !via;
  if (!via) return;
  const x = guion.reloj(ms) / escalaDeCarriles();
  $("ahora").style.transform = `translateX(${via.offsetLeft + x * via.clientWidth}px)`;
}

export function dibujarCarriles() {
  carriles.clear();
  $("carriles").replaceChildren(crear("div", { id: "ahora", hidden: true }));
  const c = corrida();
  $("ruta").hidden = Boolean(caso()?.porCarreras) || !c || c.peticiones.length === 0;
  $("leyenda").replaceChildren(...["trabajo", "espera", "cola"].map((clase) =>
    crear("li", {}, crear("i", { class: clase }), t.leyenda[clase])));
  if ($("ruta").hidden) return;
  c.peticiones.forEach(agregarCarril);
  ubicarCarriles();
}

function elegirPeticion(p) {
  corrida().elegida = p;
  carriles.forEach(({ carril }, peticion) => carril.setAttribute("aria-pressed", peticion === p));
  dibujarDetalle();
}
