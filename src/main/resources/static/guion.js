// El guion de la repetición en cámara lenta: dónde está cada auto en cada momento, y qué se cuenta.
// Los momentos y sus milisegundos salen de lo que midió la API. Lo único agregado es el viaje entre un
// punto y otro, que en la realidad no existe: mientras un auto viaja, el reloj casi no avanza.
import { esEspera, vencioElLock } from "./api.js";

/** Los puntos de la calle, de 0 a 1. */
export const LUGAR = { salida: 0.03, clave: 0.27, conductor: 0.47, cruce: 0.69, bahia: 0.93 };

export const entre = (desde, hasta, x) => desde + (hasta - desde) * x;
export const claseDe = (p) => (p.status !== 201 ? "rechazada" : p.replay ? "replay" : "creada");

const creo = (p) => p.status === 201 && !p.replay;

// Cuando dos cosas pasan a la vez, primero se cuenta la causa
const ORDEN = ["guardaClave", "bloquea", "crea", "creaIngenua"];
const prioridad = ({ tipo }) => (ORDEN.includes(tipo) ? ORDEN.indexOf(tipo) : ORDEN.length);

/**
 * Traduce las peticiones medidas a tramos de recorrido y a momentos para contar.
 * t es el tiempo de la escena, que incluye los viajes; ms es el medido, desde el inicio de la corrida.
 */
export function armarGuion(peticiones, inicio) {
  const real = Math.max(...peticiones.map((p) => p.fin)) - inicio;
  const calle = {
    viajeCompleto: Math.max(real * 0.5, 2),
    momentos: [],
    cierres: { clave: [], conductor: [] },
    cerradaDesde: {},                      // la última vez que se cerró cada barrera
    commits: [],                           // { fin, t }: el medido y el de la escena
  };

  // Primero las que crean: son las que hacen esperar a las demás
  const autos = new Map();
  for (const p of [...peticiones].sort((a, b) => creo(b) - creo(a) || a.fin - b.fin)) {
    const claveCompartida = peticiones.some((otra) => otra !== p && otra.headers["Idempotency-Key"] === p.headers["Idempotency-Key"]);
    autos.set(p, new Recorrido(p, inicio, calle, claveCompartida).completo());
  }

  const { momentos, cierres } = calle;
  const llegaElUltimo = Math.max(...[...autos.values()].map((a) => a.tramos.at(-1).hasta));
  momentos.sort((a, b) => a.t - b.t || prioridad(a) - prioridad(b));
  const reloj = armarReloj(momentos, llegaElUltimo, real);
  const contados = separar(agrupar(momentos, llegaElUltimo * 0.06), llegaElUltimo * 0.06);
  return { autos, cierres, total: Math.max(llegaElUltimo, contados.at(-1).t), real, reloj, momentos: contados };
}

/** El viaje de un auto. Anota en la calle, que es de todos, lo que hace esperar a los que vienen después. */
class Recorrido {
  constructor(p, inicio, calle, claveCompartida) {
    this.p = p;
    this.calle = calle;
    this.claveCompartida = claveCompartida;
    this.sale = p.envio - inicio;
    this.fin = p.fin - inicio;
    this.lugar = "salida";
    this.libre = this.sale;                  // cuándo terminó el tramo anterior
    this.tramos = [];
    this.esperas = [];
    this.hasta = {};                         // paso → cuándo terminó, medido
    let reloj = this.sale;
    for (const paso of p.pasos) this.hasta[paso.nombre] = reloj += paso.ms;
  }

  completo() {
    if (this.p.ruta.includes("ingenuo")) this.cruzarSinBarreras();
    else this.cruzarLasBarreras();
    return { tramos: this.tramos, esperas: this.esperas, resultado: this.volverOEstacionar() };
  }

  /** Va hasta un punto, no antes de `cuando`. Devuelve cuándo salió. */
  viajar(cuando, destino) {
    const desde = Math.max(cuando, this.libre);
    this.libre = desde + Math.abs(LUGAR[destino] - LUGAR[this.lugar]) * this.calle.viajeCompleto;
    this.tramos.push({ desde, hasta: this.libre, de: this.lugar, a: destino });
    this.lugar = destino;
    return desde;
  }

  contar(tipo, t, ms) {
    this.calle.momentos.push({ tipo, t, ms, quienes: [this.p.quien] });
  }

  cruzarSinBarreras() {
    this.viajar(0, "cruce");
    if (this.p.status === 201) this.contar("libreIngenua", this.libre, this.hasta.verificar);
  }

  cruzarLasBarreras() {
    const { p, hasta } = this;
    const vencio = vencioElLock(p);
    this.viajar(0, "clave");
    if (p.pasos.length === 0 && !vencio) return;
    const pasoClave = this.esperarEn("clave", this.sale);
    if (hasta.conductor === undefined && !(vencio && hasta.clave !== undefined)) {
      this.libre = Math.max(this.libre, pasoClave);
      return;
    }
    const cierraClave = this.viajar(pasoClave, "conductor");
    this.contar("guardaClave", cierraClave, hasta.clave);
    const pasoConductor = this.esperarEn("conductor", hasta.clave);
    if (hasta.verificar === undefined) return;
    const cierraConductor = this.viajar(pasoConductor, "cruce");
    if (p.status === 201) this.contar("bloquea", cierraConductor, hasta.conductor);
    this.cerrar(cierraClave, cierraConductor);
  }

  /** Espera a que se abra una barrera. Devuelve cuándo puede seguir. */
  esperarEn(nombre, llegadaReal) {
    const { commits, cerradaDesde } = this.calle;
    const suelta = this.hasta[nombre] ?? this.fin;
    const espero = this.p.pasos.some((paso) => paso.nombre === nombre && esEspera(paso));
    if (!espero && this.hasta[nombre] !== undefined) return suelta;
    // Quien la soltó terminó antes; 20 ms es lo que puede tardar su respuesta en llegar al navegador
    const commit = commits.filter((c) => c.fin - 20 <= suelta).at(-1)?.t ?? 0;
    const cerrada = cerradaDesde[nombre] ?? { t: 0, ms: 0 };
    const desde = Math.max(this.libre, cerrada.t);
    const abre = Math.max(suelta, desde, commit);
    this.esperas.push({ desde, hasta: abre, ms: suelta - llegadaReal, llegadaReal });
    this.contar(nombre === "clave" ? "esperaClave" : "esperaConductor", desde, Math.max(llegadaReal, cerrada.ms));
    return abre;
  }

  /** Las dos barreras quedan cerradas hasta que termina la transacción. */
  cerrar(cierraClave, cierraConductor) {
    const { cierres, cerradaDesde } = this.calle;
    const suelta = Math.max(this.fin, this.libre);
    cerradaDesde.clave = { t: cierraClave, ms: this.hasta.clave };
    cerradaDesde.conductor = { t: cierraConductor, ms: this.hasta.conductor };
    if (this.claveCompartida) cierres.clave.push([cierraClave, suelta]);
    cierres.conductor.push([cierraConductor, suelta]);
  }

  /** El final: estaciona el que creó la reserva, y vuelve el que no. */
  volverOEstacionar() {
    const { p, fin } = this;
    const llega = this.viajar(fin, creo(p) ? "bahia" : "salida");
    if (creo(p)) {
      this.calle.commits.push({ fin, t: llega });
      this.contar(p.ruta.includes("ingenuo") ? "creaIngenua" : "crea", llega, fin);
    } else {
      this.contar(p.replay ? "copia" : [404, 409, 422].includes(p.status) && !vencioElLock(p) ? `error${p.status}` : "rechaza", llega, fin);
    }
    return llega;
  }
}

/** Del tiempo de la escena al medido: coinciden en cada momento y entre uno y otro avanza parejo. */
function armarReloj(momentos, total, real) {
  const marcas = [[0, 0]];
  for (const { t, ms } of [...momentos, { t: total, ms: real }]) {
    const [tAnterior, msAnterior] = marcas.at(-1);
    if (t > tAnterior) marcas.push([t, Math.min(real, Math.max(ms, msAnterior))]);
  }
  return (t) => {
    const i = marcas.findIndex(([hasta]) => t <= hasta);
    if (i <= 0) return i === 0 ? 0 : real;
    const [[t0, ms0], [t1, ms1]] = [marcas[i - 1], marcas[i]];
    return entre(ms0, ms1, (t - t0) / (t1 - t0));
  };
}

/** Junta lo que les pasa a varios casi a la vez, para contarlo en una frase. */
function agrupar(momentos, cerca) {
  const grupos = [];
  for (const m of momentos) {
    const igual = grupos.findLast((g) => g.tipo === m.tipo && m.t - g.t <= cerca * g.quienes.length);
    if (igual && m.tipo !== "creaIngenua") {
      igual.quienes.push(...m.quienes);
      igual.ms = Math.min(igual.ms, m.ms);
    } else {
      grupos.push({ ...m, quienes: [...m.quienes] });
    }
  }
  grupos.filter((g) => g.tipo === "creaIngenua").slice(1).forEach((g) => { g.tipo = "duplica"; });
  return grupos;
}

/** Deja tiempo para leer cada frase cuando dos momentos caen juntos. */
function separar(momentos, minimo) {
  momentos.forEach((m, i) => { if (i > 0) m.t = Math.max(m.t, momentos[i - 1].t + minimo); });
  return momentos;
}
