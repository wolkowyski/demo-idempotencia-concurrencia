// La repetición en cámara lenta: la escena, sus mandos y la lista de momentos.
import { $, crear, simbolo } from "./dom.js";
import { dibujarCarreras } from "./carreras.js";
import { FECHA } from "./casos.js";
import { Escena } from "./escena.js";
import { MANUAL, actual, caso, corrida, ejecutando, nombreDeVarios, peticionesALaVista, t } from "./estado.js";
import { armarGuion } from "./guion.js";
import { marcarAhora } from "./linea.js";

const PASOS_DEL_CABEZAL = 1000;

let escena;                                   // la calle del caso en pantalla
let repeticion;                               // { guion, ms, cuadro }: por dónde va

/** Qué quiere decir el color de cada auto. Son los mismos de la línea de tiempo y del detalle. */
export function dibujarColores() {
  $("colores").replaceChildren(...["creada", "replay", "rechazada"].map((clase) => {
    const auto = simbolo("auto", "0 0 54 30");
    auto.classList.add("auto", clase);
    return crear("li", {}, auto, t.colores[clase]);
  }));
}

export function dibujarEscena() {
  detener();
  repeticion = undefined;
  const c = corrida();
  const porCarreras = caso()?.porCarreras;
  $("escena").hidden = Boolean(porCarreras);
  $("carreras").hidden = !porCarreras;
  $("colores").hidden = Boolean(porCarreras);
  $("mandos").hidden = true;
  if (porCarreras) {
    escena = undefined;
    dibujarCarreras();
    $("subtitulo").textContent = t.carreras.explicacion;
    return;
  }
  const lista = c?.resultado && c.peticiones.length > 0 ? c.peticiones : previa();
  const pedido = lista[0].body;
  const conductor = pedido?.conductorId ?? caso()?.conductor ?? 7;
  const [, mes, dia, hora] = (pedido?.fechaHora ?? FECHA).match(/^\S*?-(\d\d)-(\d\d)T(\d\d:\d\d)/) ?? [];
  escena = new Escena($("escena"), lista, {
    con: t.escena.con, sin: t.escena.sin, cuenta: t.escena.cuenta, espera: t.escena.espera,
    resultado: (p) => (p.replay ? t.escena.copia : p.status === 0 ? "" : String(p.status)),
  }, [t.escena.conductor(conductor), hora ? t.escena.horario(dia, mes, hora) : ""]);
  if (!c?.resultado || c.resultado.error) {
    $("subtitulo").textContent = ejecutando ? t.repeticion.enVivo : t.repeticion.antes;
    return;
  }
  repeticion = { guion: armarGuion(c.peticiones, c.inicio), ms: 0 };
  escena.cargar(repeticion.guion);
  $("mandos").hidden = false;
  $("velocidad").textContent = t.repeticion.velocidad(Math.max(1, Math.round(duracionEnPantalla() / repeticion.guion.real)));
  irAlMomento(repeticion.guion.total);
}

/** Los autos que se ven antes de ejecutar. */
const previa = () => (actual === MANUAL ? [{ quien: ["manual", peticionesALaVista().length + 1], ruta: $("ruta-manual").value }]
  : caso().previa.map((quien) => ({ quien, ruta: caso().ruta })));

const duracionEnPantalla = () => Math.min(12000, Math.max(4500, 4000 + repeticion.guion.total * 16));

export function irAlMomento(ms) {
  const { guion } = repeticion;
  repeticion.ms = Math.min(guion.total, Math.max(0, ms));
  escena.dibujar(repeticion.ms);
  $("cabezal").value = Math.round((repeticion.ms / guion.total) * PASOS_DEL_CABEZAL);
  $("reloj").textContent = `${Math.round(guion.reloj(repeticion.ms))} ms`;
  marcarMomento();
  marcarAhora(repeticion);
  dibujarBotonDeReproducir();
}

export function reproducir() {
  if (!repeticion) return;
  if (repeticion.ms >= repeticion.guion.total) repeticion.ms = 0;
  const porMilisegundo = repeticion.guion.total / duracionEnPantalla();
  let antes = performance.now();
  const avanzar = (ahora) => {
    const ms = repeticion.ms + Math.max(0, ahora - antes) * porMilisegundo;
    antes = ahora;
    repeticion.cuadro = ms < repeticion.guion.total ? requestAnimationFrame(avanzar) : undefined;
    irAlMomento(ms);
  };
  repeticion.cuadro = requestAnimationFrame(avanzar);
  dibujarBotonDeReproducir();
}

export function detener() {
  if (!repeticion?.cuadro) return;
  cancelAnimationFrame(repeticion.cuadro);
  repeticion.cuadro = undefined;
  dibujarBotonDeReproducir();
}

function dibujarBotonDeReproducir() {
  const accion = repeticion.cuadro ? "pausar" : repeticion.ms < repeticion.guion.total ? "seguir" : "deNuevo";
  const boton = $("reproducir");
  if (boton.lastChild?.data === t.repeticion[accion]) return;      // se llama en cada cuadro
  boton.replaceChildren(simbolo(accion === "pausar" ? "pausa" : "play"), t.repeticion[accion]);
}

const fraseDe = (momento) => t.momentos[momento.tipo](nombreDeVarios(momento.quienes), momento.quienes.length > 1);

export function dibujarMomentos() {
  $("momentos").hidden = !repeticion;
  $("lista-momentos").replaceChildren(...(repeticion?.guion.momentos ?? []).map((momento) =>
    crear("li", {}, crear("button", { type: "button", onclick: () => { detener(); irAlMomento(momento.t + repeticion.guion.total * 0.05); } },
      crear("b", {}, `${Math.round(momento.ms)} ms`), crear("span", {}, fraseDe(momento))))));
}

export function marcarMomento() {
  const { guion, ms } = repeticion;
  const indice = guion.momentos.findLastIndex((m) => m.t <= ms);
  $("subtitulo").textContent = indice < 0 ? t.repeticion.salen : fraseDe(guion.momentos[indice]);
  [...$("lista-momentos").querySelectorAll("button")].forEach((boton, i) => {
    boton.classList.toggle("futuro", i > indice);
    if (i === indice) boton.setAttribute("aria-current", "step");
    else boton.removeAttribute("aria-current");
  });
}

export const hayRepeticion = () => repeticion !== undefined;

/** Después de cambiar el ancho de la ventana: la calle se dibuja de nuevo en el mismo momento. */
export function redibujarEscena() {
  const ms = repeticion?.ms;
  dibujarEscena();
  if (repeticion) irAlMomento(ms);
}

export function conectarMandos() {
  $("reproducir").addEventListener("click", () => (repeticion.cuadro ? detener() : reproducir()));
  $("cabezal").addEventListener("input", (e) => {
    detener();
    irAlMomento((e.target.value / PASOS_DEL_CABEZAL) * repeticion.guion.total);
  });
}
