// La línea de tiempo: un carril por petición, con lo que trabajó y lo que esperó, a escala.
import { esEspera, msEsperando, tramos } from "./api.js";
import { dibujarDetalle } from "./detalle.js";
import { $, crear } from "./dom.js";
import { MANUAL, actual, caso, corrida, nombreDe, peticionesALaVista, t } from "./estado.js";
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

/** A mano, el carril también dice qué se mandó: sin eso no se pueden comparar dos envíos. */
function resumenDelEnvio(p) {
  const clave = p.ruta.includes("ingenuo") ? t.manual.sinMirarClave : p.headers["Idempotency-Key"]?.slice(1, -1) ?? t.manual.sinClave;
  const texto = t.manual.resumen(p.body.conductorId, clave);
  return crear("small", { title: texto }, texto);
}

export function agregarCarril(p) {
  const via = crear("span", { class: "via" });
  const llegada = crear("span", { class: "llegada" });
  const primera = [...carriles.keys()].at(-1)?.inicio !== p.inicio;
  const carril = crear("button", { type: "button", class: primera ? "carril primera" : "carril", onclick: () => elegirPeticion(p) },
    crear("span", { class: "quien" }, nombreDe(p.quien), actual === MANUAL && resumenDelEnvio(p)), via, llegada);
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

/** Cada envío arranca en cero, así los de antes y el último se comparan con la misma escala. */
const escalaDeCarriles = () => {
  const ahora = performance.now();
  return Math.max(40, ...peticionesALaVista().map((p) => (p.enCurso ? ahora : p.fin) - p.inicio)) * 1.03;
};

/** Ubica todo según la escala, que crece mientras haya peticiones en curso. */
export function ubicarCarriles() {
  const peticiones = peticionesALaVista();
  const ahora = performance.now();
  const total = escalaDeCarriles();
  const poner = (e, desde, ms) => {
    e.style.left = `${(desde / total) * 100}%`;
    if (ms !== undefined) e.style.width = `${(Math.max(ms, 0) / total) * 100}%`;
  };
  for (const p of peticiones) {
    const partes = [...carriles.get(p).via.children];
    if (p.enCurso) { poner(partes[0], p.t0 - p.inicio, ahora - p.t0); continue; }
    poner(partes.shift(), p.t0 - p.inicio, p.envio - p.t0);
    poner(partes.pop(), p.fin - p.inicio);
    let desde = p.envio - p.inicio;
    tramos(p).forEach(({ ms }, i) => { poner(partes[i], desde, ms); desde += ms; });
  }
  dibujarEje(total);
  const respondidas = peticiones.filter((p) => !p.enCurso && p.status !== 0).length;
  $("respondidas").textContent = t.ruta.respondidas(respondidas, peticiones.length);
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

/** La raya que une la línea de tiempo con la escena, que muestra solo el último envío. */
export function marcarAhora({ guion, ms }) {
  const { carril, via } = carriles.get(corrida().peticiones[0]) ?? {};
  $("ahora").hidden = !via;
  if (!via) return;
  const x = guion.reloj(ms) / escalaDeCarriles();
  $("ahora").style.top = `${carril.offsetTop}px`;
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
  const textos = actual === MANUAL ? t.manual.lista : t.ruta;
  $("ruta-titulo").textContent = textos.titulo;
  $("ruta-texto").textContent = textos.texto;
  peticionesALaVista().forEach(agregarCarril);
  ubicarCarriles();
}

function elegirPeticion(p) {
  corrida().elegida = p;
  carriles.forEach(({ carril }, peticion) => carril.setAttribute("aria-pressed", peticion === p));
  dibujarDetalle();
}
