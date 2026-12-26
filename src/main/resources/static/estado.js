// Lo que comparten las partes del panel: el idioma, el caso que se ve y la última corrida de cada uno.
// Se lee importándolo; lo cambian solo las funciones de este archivo.
import { CASOS } from "./casos.js";
import { TEXTOS } from "./textos.js";

export const MANUAL = "manual";

export let idioma = leerIdioma();
export let t = TEXTOS[idioma];
export let actual = CASOS[0].id;              // id del caso, o MANUAL
export let ejecutando = false;
export const corridas = new Map();            // última corrida de cada caso: { peticiones, inicio, filas, resultado, elegida, anteriores }

export const corrida = () => corridas.get(actual);
/** Las de la última corrida y, a mano, también las de los envíos anteriores. */
export const peticionesALaVista = () => [...(corrida()?.anteriores ?? []), ...(corrida()?.peticiones ?? [])];
export const caso = () => CASOS.find((c) => c.id === actual);

export function elegirCaso(id) { actual = id; }

export function anotarEjecucion(valor) { ejecutando = valor; }

export function usarElOtroIdioma() {
  idioma = idioma === "es" ? "en" : "es";
  t = TEXTOS[idioma];
  try { localStorage.setItem("idioma", idioma); } catch { /* queda para esta visita */ }
}

function leerIdioma() {
  try {
    const guardado = localStorage.getItem("idioma");
    if (guardado in TEXTOS) return guardado;
  } catch { /* sin almacenamiento: se usa el del navegador */ }
  return navigator.language.startsWith("es") ? "es" : "en";
}

export const nombreDe = ([tipo, n]) => t.quien[tipo](n);
export const nombreDeVarios = (quienes) => (quienes.length === 1 ? nombreDe(quienes[0])
  : t.varios[quienes[0][0]](quienes.map(([, n]) => n).sort((a, b) => a - b)));
