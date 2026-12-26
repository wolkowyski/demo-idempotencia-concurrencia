// El caso 6: cien carreras por fila, y una casilla por carrera con los autos que terminaron adentro.
import { CARRERAS, SEPARACIONES_MS } from "./casos.js";
import { $, crear, simbolo } from "./dom.js";
import { corrida, t } from "./estado.js";

/** Una fila por separación entre los dos pedidos, y la última para la versión corregida. */
export const filasVacias = () => [...SEPARACIONES_MS, 0].map(() => []);

export function dibujarCarreras() {
  const filas = corrida()?.filas ?? filasVacias();
  $("carreras").replaceChildren(...filas.map((fila, i) => {
    const corregida = i === SEPARACIONES_MS.length;
    return crear("div", { class: corregida ? "carrera corregida" : "carrera" },
      crear("span", { class: "quien" }, corregida ? t.carreras.corregida : t.carreras.fila(SEPARACIONES_MS[i])),
      crear("div", { class: "casillas", "aria-hidden": "true" }, ...Array.from({ length: CARRERAS }, (_, n) => casilla(fila[n]))),
      crear("span", {}, cuantasDobles(fila)));
  }));
}

const cuantasDobles = (fila) => (fila.length === 0 ? "" : t.carreras.dobles(fila.filter((n) => n > 1).length, fila.length));

const casilla = (reservas = 0) => crear("span", { class: reservas > 1 ? "casilla doble" : "casilla" },
  ...Array.from({ length: reservas }, () => simbolo("auto-parado", "0 0 30 54")));

export function anotarCarrera(filas, fila, reservas) {
  filas[fila].push(reservas);
  const [, casillas, cuenta] = $("carreras").children[fila].children;
  casillas.children[filas[fila].length - 1].replaceWith(casilla(reservas));
  cuenta.textContent = cuantasDobles(filas[fila]);
}
