// Las tres tablas de la base, que se leen de la API.
import { leerBase, vaciarBase } from "./api.js";
import { $, conCodigo, crear } from "./dom.js";
import { t } from "./estado.js";

const FILAS_POR_TABLA = 8;

export let base = { reservas: [], reservasIngenuas: [], claves: [] };
let filasVistas = new Set();
let conexion = "conectando";                  // conectando, conectada o caida

export function dibujarConexion(estado = conexion) {
  conexion = estado;
  $("conexion").className = estado;
  $("conexion").textContent = t.conexion[estado];
  $("api").hidden = estado !== "caida";
}

export function dibujarTablas() {
  const horario = (f) => `${f.conductor_id} ${f.fecha_hora}`;
  const columnasReserva = [["id", "id"], ["cliente_id", "cliente"], ["conductor_id", "conductor"], ["fecha_hora", "fecha_hora"]];
  const tabla = (nombre, nota, filas, columnas, claveDeFila) => {
    const veces = new Map();
    if (columnas === columnasReserva) filas.forEach((f) => veces.set(horario(f), (veces.get(horario(f)) ?? 0) + 1));
    const dobles = [...veces.values()].filter((n) => n > 1).length;
    const cuerpo = filas.slice(0, FILAS_POR_TABLA).map((f) => {
      const id = `${nombre} ${claveDeFila(f)}`;
      const nueva = !filasVistas.has(id);
      filasVistas.add(id);
      return crear("tr", { class: `${nueva ? "nueva" : ""} ${veces.get(horario(f)) > 1 ? "doble" : ""}` },
        ...columnas.map(([campo]) => crear("td", {}, String(f[campo] ?? ""))));
    });
    return crear("div", { class: "tabla" },
      crear("h4", {}, nombre, crear("span", {}, String(filas.length))),
      crear("p", {}, ...conCodigo(nota)),
      dobles > 0 && crear("p", { class: "dobles" }, t.base.dobles(dobles)),
      filas.length === 0 ? crear("p", {}, t.base.sinFilas)
        : crear("table", {}, crear("thead", {}, crear("tr", {}, ...columnas.map(([, titulo]) => crear("th", { scope: "col" }, titulo)))),
          crear("tbody", {}, ...cuerpo)),
      filas.length > FILAS_POR_TABLA && crear("p", {}, t.base.mas(filas.length - FILAS_POR_TABLA)));
  };
  $("tablas").replaceChildren(
    tabla("reservas", t.base.reservas, base.reservas, columnasReserva, (f) => f.id),
    tabla("reservas_ingenuas", t.base.reservasIngenuas, base.reservasIngenuas, columnasReserva, (f) => f.id),
    tabla("idempotency_records", t.base.claves, base.claves,
      [["clave", "clave"], ["hash", "hash"], ["estado", "estado"], ["status_http", "status"]], (f) => f.clave));
}

export async function actualizarBase() {
  try {
    const nueva = await leerBase();
    dibujarConexion("conectada");
    if (JSON.stringify(nueva) !== JSON.stringify(base)) {
      base = nueva;
      dibujarTablas();
    }
  } catch (e) {
    dibujarConexion("caida");
    throw e;
  }
}

export async function vaciar() {
  await vaciarBase();
  filasVistas = new Set();
  await actualizarBase();
}
