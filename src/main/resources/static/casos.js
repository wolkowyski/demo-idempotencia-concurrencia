// Los seis casos: qué manda cada uno y qué tiene que quedar en la base.
// Los textos están en textos.js.
import { msEsperando } from "./api.js";

export const FECHA = "2026-11-12T18:00:00";

const CORREGIDA = "/reservas";
const INGENUA = "/ingenuo/reservas";

const pedido = (clienteId, conductorId, fechaHora = FECHA) => ({ clienteId, conductorId, fechaHora });
const claveNueva = (nombre) => `${nombre}-${Date.now().toString(36)}`;
const uno_a = (n) => Array.from({ length: n }, (_, i) => i + 1);

// Quiénes participan, para dibujarlos antes de ejecutar
const intentos = (n) => uno_a(n).map((i) => ["intento", i]);
const CLIENTES = [["cliente", 101], ["cliente", 102]];

const cuenta = (filas, conductor) => filas.filter((f) => Number(f.conductor_id) === conductor).length;
const creo = (p) => p.status === 201 && !p.replay;
const repitio = (p) => p.status === 201 && p.replay;
const duracion = (p) => p.fin - p.envio;
const promedio = (numeros) => Math.round(numeros.reduce((a, b) => a + b, 0) / (numeros.length || 1));

/** Una comprobación del cartel: nombre del texto, si se cumplió, qué se esperaba y los valores que muestra. */
const prueba = (texto, ok, esperado, ...valores) => ({ texto, ok, esperado, valores });

const resultado = (pruebas, datos, destacada, siCumple = "ok") =>
  ({ tipo: pruebas.every((x) => x.ok) ? siCumple : "falla", pruebas, datos, destacada });

// Caso 6: cuánto después sale la segunda petición de cada carrera, y cuántas carreras se corren.
export const SEPARACIONES_MS = [0, 1, 2, 5];
export const CARRERAS = 20;

/** Espera activa: setTimeout no baja de 4 ms y acá hacen falta separaciones de 1 ms. */
async function esperar(ms) {
  const hasta = performance.now() + ms;
  while (performance.now() < hasta) {
    await new Promise((listo) => {
      const canal = new MessageChannel();
      canal.port1.onmessage = listo;
      canal.port2.postMessage(0);
    });
  }
}

export const CASOS = [
  {
    id: 1, diapositivas: [18], grupo: "reintentos", ruta: CORREGIDA, conductor: 1, previa: intentos(10),
    async correr(enviar) {
      const clave = claveNueva("caso1");
      for (const n of uno_a(10)) await enviar({ quien: ["intento", n], ruta: CORREGIDA, clave, body: pedido(42, 1) });
    },
    medir(ps, base) {
      const reservas = cuenta(base.reservas, 1);
      const replays = ps.filter(repitio);
      const iguales = ps.every((p) => p.cuerpo === ps[0].cuerpo);
      return resultado([
        prueba("reservas", reservas === 1, 1, 1, reservas),
        prueba("respuestas", ps.filter(creo).length === 1 && replays.length === 9, [1, 9], ps.filter(creo).length, replays.length),
        prueba("iguales", iguales, undefined, iguales),
      ], { reservas, primera: Math.round(duracion(ps[0])), reintento: promedio(replays.map(duracion)) }, ps[1]);
    },
  },
  {
    id: 2, diapositivas: [12, 18], grupo: "reintentos", ruta: CORREGIDA, conductor: 2, previa: intentos(10),
    correr(enviar) {
      const clave = claveNueva("caso2");
      return Promise.all(uno_a(10).map((n) => enviar({ quien: ["intento", n], ruta: CORREGIDA, clave, body: pedido(42, 2) })));
    },
    medir(ps, base) {
      const reservas = cuenta(base.reservas, 2);
      const esperaron = ps.filter((p) => msEsperando(p) > 0);
      const primera = ps.find(creo);
      return resultado([
        prueba("reservas", reservas === 1, 1, 2, reservas),
        prueba("respuestas", ps.filter(creo).length === 1 && ps.filter(repitio).length === 9, [1, 9], ps.filter(creo).length, ps.filter(repitio).length),
      ], {
        reservas, primera: primera?.quien, esperaron: esperaron.length,
        espera: Math.max(0, ...esperaron.map(msEsperando)), enCola: ps.length - 1 - esperaron.length,
      }, esperaron[0] ?? primera);
    },
  },
  {
    id: 3, diapositivas: [19], grupo: "reintentos", ruta: CORREGIDA, conductor: 3, previa: [["original"], ["reuso"]],
    async correr(enviar) {
      const clave = claveNueva("caso3");
      await enviar({ quien: ["original"], ruta: CORREGIDA, clave, body: pedido(42, 3) });
      await enviar({ quien: ["reuso"], ruta: CORREGIDA, clave, body: pedido(42, 6) });
    },
    medir([original, reuso], base) {
      return resultado([
        prueba("estados", original.status === 201 && reuso.status === 422, [201, 422], [original.status, reuso.status]),
        prueba("reservas", cuenta(base.reservas, 6) === 0, 0, 6, cuenta(base.reservas, 6)),
        prueba("reservas", cuenta(base.reservas, 3) === 1, 1, 3, cuenta(base.reservas, 3)),
      ], { status: reuso.status }, reuso);
    },
  },
  {
    id: 4, diapositivas: [20], grupo: "carreras", ruta: INGENUA, conductor: 4, previa: CLIENTES,
    correr: (enviar) => Promise.all([101, 102].map((c) =>
      enviar({ quien: ["cliente", c], ruta: INGENUA, body: pedido(c, 4) }))),
    medir(ps, base) {
      const reservas = cuenta(base.reservasIngenuas, 4);
      return resultado([
        prueba("reservas", reservas === 2, 2, 4, reservas),
        prueba("estados", ps.every((p) => p.status === 201), [201, 201], ps.map((p) => p.status)),
      ], { reservas }, ps[1], "bug");
    },
  },
  {
    id: 5, diapositivas: [20], grupo: "carreras", ruta: CORREGIDA, conductor: 5, previa: CLIENTES,
    correr: (enviar) => Promise.all([101, 102].map((c) =>
      enviar({ quien: ["cliente", c], ruta: CORREGIDA, clave: claveNueva(`caso5-${c}`), body: pedido(c, 5) }))),
    medir(ps, base) {
      const reservas = cuenta(base.reservas, 5);
      const primera = ps.find(creo);
      const rechazada = ps.find((p) => p.status === 409);
      return resultado([
        prueba("reservas", reservas === 1, 1, 5, reservas),
        prueba("estados", Boolean(primera && rechazada), [201, 409], ps.map((p) => p.status).sort()),
      ], { reservas, primera: primera?.quien, rechazada: rechazada?.quien, espera: rechazada && msEsperando(rechazada) }, rechazada);
    },
  },
  {
    id: 6, grupo: "carreras", porCarreras: true,
    /** Cada carrera usa otro horario. alTerminar recibe la fila, y cuántas reservas quedaron en esa carrera. */
    async correr(enviar, alTerminar) {
      const correrFila = async (fila, ruta, separacion) => {
        for (const n of uno_a(CARRERAS)) {
          const horario = new Date(Date.UTC(2026, 10, 12 + fila, 0, 30 * n)).toISOString().slice(0, 19);
          const mandar = (c) => enviar({
            quien: ["cliente", c], ruta, body: pedido(c, 8, horario), ventanaMs: 0,
            clave: ruta === CORREGIDA ? claveNueva(`caso6-${n}-${c}`) : undefined,
          });
          const primera = mandar(101);
          await esperar(separacion);
          const respuestas = await Promise.all([primera, mandar(102)]);
          alTerminar(fila, respuestas.filter((p) => p.status === 201).length);
        }
      };
      for (const [fila, ms] of SEPARACIONES_MS.entries()) await correrFila(fila, INGENUA, ms);
      await correrFila(SEPARACIONES_MS.length, CORREGIDA, 0);
    },
    medir(_ps, base, filas) {
      const dobles = filas.map((fila) => fila.filter((reservas) => reservas > 1).length);
      const corregida = dobles.pop();
      const ingenua = dobles.reduce((a, b) => a + b, 0);
      const enBase = cuenta(base.reservas, 8);
      return resultado([
        prueba("dobles", corregida === 0, 0, corregida, CARRERAS),
        prueba("reservas", enBase === CARRERAS, CARRERAS, 8, enBase),
      ], { ingenua, corregida, total: dobles.length * CARRERAS, dobles }, undefined, ingenua > 0 ? "bug" : "ok");
    },
  },
];
