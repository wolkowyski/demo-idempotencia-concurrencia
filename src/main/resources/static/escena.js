// El dibujo de la repetición, vista desde arriba: cada auto es una petición, las barreras son los dos bloqueos
// de PostgreSQL y el lugar para estacionar es el conductor en ese horario. Qué pasa y cuándo lo dice guion.js.
import { LUGAR, claseDe, entre } from "./guion.js";

const SVG = "http://www.w3.org/2000/svg";

const limitar = (x, min, max) => Math.min(max, Math.max(min, x));
const suavizar = (x) => x * x * (3 - 2 * x);

function svg(etiqueta, atributos = {}, ...hijos) {
  const e = document.createElementNS(SVG, etiqueta);
  Object.entries(atributos).forEach(([nombre, valor]) => e.setAttribute(nombre, valor));
  e.append(...hijos);
  return e;
}

/** El plano de la calle: horizontal cuando hay ancho, vertical en el teléfono. */
class Plano {
  constructor(ancho, cantidad) {
    this.vertical = ancho < 640;
    this.cantidad = cantidad;
    this.separacion = this.vertical ? Math.min(76, (ancho - 24) / cantidad) : cantidad > 4 ? 31 : 76;
    this.escala = Math.min(1.75, this.separacion / 36);   // de los autos: 54 x 30 a escala 1
    this.via = cantidad * this.separacion + 12;
    this.ancho = ancho;
    this.borde = this.vertical ? (ancho - this.via) / 2 : 84;
    this.alto = this.vertical ? 640 : this.borde + this.via + 34;
    this.centro = (cantidad - 1) / 2;
    this.apretado = this.vertical && (cantidad > 4 || ancho < 380);   // sin lugar para textos junto a cada auto
    this.enLaVereda = this.vertical && cantidad <= 2;
  }

  /** De (avance de 0 a 1, carril) a coordenadas. */
  punto(avance, carril) {
    const a = this.vertical ? 34 + avance * (this.alto - 80) : 34 + avance * (this.ancho - 90);
    const c = this.borde + 6 + this.separacion * (carril + 0.5);
    return this.vertical ? [c, a] : [a, c];
  }

  /** Rectángulo de `largo` px a lo largo de la calle y `ancho` px a lo ancho, centrado en el punto. */
  caja(avance, carril, largo, ancho, corrimiento = 0) {
    const [x, y] = this.punto(avance, carril);
    return this.vertical
      ? { x: x - ancho / 2, y: y - largo / 2 + corrimiento, width: ancho, height: largo }
      : { x: x - largo / 2 + corrimiento, y: y - ancho / 2, width: largo, height: ancho };
  }

  trazo(puntos) {
    return puntos.map(([a, c, mas = 0], i) => {
      const [x, y] = this.punto(a, c);
      const [px, py] = this.vertical ? [x + mas, y] : [x, y + mas];
      return `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`;
    }).join(" ");
  }
}

export class Escena {
  /**
   * peticiones: las de la corrida, o las que va a mandar el caso si todavía no se ejecutó.
   * textos: los de la escena en el idioma actual. bahia: qué dice el cartel del lugar.
   */
  constructor(contenedor, peticiones, textos, bahia) {
    this.contenedor = contenedor;
    this.peticiones = peticiones;
    this.textos = textos;
    this.ingenua = peticiones[0].ruta.includes("ingenuo");
    this.plano = new Plano(contenedor.clientWidth, peticiones.length);
    this.dibujarCalle(bahia);
    this.autos = peticiones.map((p, i) => this.dibujarAuto(p, i));
    this.dibujarPorticos();
    this.estacionar();
  }

  dibujarCalle([lugar, horario]) {
    const { plano, ingenua } = this;
    const n = plano.cantidad;
    const auto = plano.escala * 15;                       // medio ancho de un auto
    const mitad = ingenua ? Math.min(plano.via / 2, auto * 1.9) : auto + 11;
    const angosta = ingenua ? [0.76, 0.84] : [0.52, 0.6];
    const lado = (signo) => [
      [-0.2, plano.centro, (signo * plano.via) / 2], [angosta[0], plano.centro, (signo * plano.via) / 2],
      [angosta[1], plano.centro, signo * mitad], [1.3, plano.centro, signo * mitad],
    ];
    this.svg = svg("svg", { viewBox: `0 0 ${plano.ancho} ${plano.alto}`, width: plano.ancho, height: plano.alto, "aria-hidden": "true" });
    this.svg.append(svg("path", { class: "calzada", d: `${plano.trazo(lado(-1))} ${plano.trazo(lado(1).reverse()).replace("M", "L")} Z` }));
    for (let i = 1; i < n; i++) {
      this.svg.append(svg("path", { class: "linea-carril", d: plano.trazo([[-0.2, i - 0.5], [angosta[0] - 0.02, i - 0.5]]) }));
    }
    if (!ingenua) {
      // La cruz amarilla de los cruces reales: no entres si no podés salir
      const [ax, ay] = plano.punto(0.61, plano.centro);
      const [bx, by] = plano.punto(0.8, plano.centro);
      const cruce = plano.vertical
        ? { x: ax - mitad, y: ay, width: mitad * 2, height: by - ay }
        : { x: ax, y: ay - mitad, width: bx - ax, height: mitad * 2 };
      this.svg.append(svg("rect", { class: "exclusiva", fill: "url(#cruzado)", ...cruce }));
    }
    this.svg.append(svg("rect", { class: "bahia", ...plano.caja(LUGAR.bahia, plano.centro, plano.escala * 54 + 20, mitad * 2 - 10) }));

    const [x, y] = plano.punto(LUGAR.bahia, plano.centro);
    this.cuenta = svg("text", { class: "cuenta", "text-anchor": plano.vertical ? "end" : "middle" });
    this.alerta = svg("g", { class: "alerta" },
      svg("rect", { x: -17, y: -17, width: 34, height: 34, rx: 4, transform: "rotate(45)" }), svg("text", { "text-anchor": "middle", y: 8 }, "!"));
    const cartel = svg("g", { class: "cartel-lugar" },
      svg("rect", { x: -62, y: -22, width: 124, height: 44, rx: 5 }),
      svg("text", { "text-anchor": "middle", y: -2 }, lugar), svg("text", { "text-anchor": "middle", y: 14, class: "horario" }, horario));
    const ubicar = (e, dx, dy) => e.setAttribute("transform", `translate(${x + dx} ${y + dy})`);
    if (plano.vertical) {
      ubicar(cartel, Math.min(mitad + 74, plano.ancho / 2 - 66), 4);
      ubicar(this.cuenta, -mitad - 14, 6);
      ubicar(this.alerta, -mitad - 46, -40);
    } else {
      ubicar(cartel, -10, -mitad - 40);
      ubicar(this.cuenta, -10, mitad + 28);
      ubicar(this.alerta, -108, -mitad - 40);
    }
    this.svg.append(cartel, this.cuenta, this.alerta);
    this.contenedor.replaceChildren(this.svg);
  }

  /** Los dos bloqueos, sobre la calle. En la versión ingenua queda el hueco donde deberían estar. */
  dibujarPorticos() {
    const { plano } = this;
    this.barreras = {};
    for (const nombre of ["clave", "conductor"]) {
      const avance = LUGAR[nombre] + (plano.vertical ? 0.058 : 0);
      const [x, y] = plano.punto(avance, plano.centro);
      const corrida = plano.vertical ? 0 : 38;
      if (!this.ingenua) {
        const largo = plano.via + 6;
        const brazo = svg("rect", plano.vertical
          ? { class: "brazo", fill: "url(#franjas)", y: -4, width: largo, height: 8 }
          : { class: "brazo", fill: "url(#franjas)", x: -4, width: 8, height: largo });
        const barrera = svg("g", {
          transform: plano.vertical ? `translate(${x - largo / 2} ${y})` : `translate(${x + corrida} ${y - largo / 2})`,
        }, brazo);
        this.barreras[nombre] = brazo;
        this.svg.append(barrera);
      }
      const texto = this.ingenua ? this.textos.sin[nombre] : this.textos.con[nombre];
      const ancho = 150;
      const portico = svg("g", {
        class: this.ingenua ? "portico ausente" : "portico",
        transform: `translate(${x + corrida} ${plano.vertical ? y + 24 : 38})`,
      }, svg("rect", { x: -ancho / 2, y: -22, width: ancho, height: 44, rx: 5 }),
      svg("text", { "text-anchor": "middle", y: -3, class: "sql" }, texto[0]), svg("text", { "text-anchor": "middle", y: 13 }, texto[1]));
      if (!plano.vertical) portico.prepend(svg("path", { class: "poste", d: `M0 22 V${plano.borde - 38}` }));
      this.svg.append(portico);
    }
  }

  dibujarAuto(p, carril) {
    const giro = svg("g", {}, svg("use", { href: "#auto", x: -27, y: -15, width: 54, height: 30, transform: `scale(${this.plano.escala})` }));
    const numero = svg("text", { class: "numero", "text-anchor": "middle", x: this.plano.vertical ? 0 : -3 * this.plano.escala, y: 4.5 * this.plano.escala ** 0.5, "font-size": 11.5 * this.plano.escala ** 0.7 }, String(p.quien[1] ?? (p.quien[0] === "original" ? "A" : "B")));
    const { apretado, enLaVereda } = this.plano;
    const etiqueta = svg("text", { class: enLaVereda ? "etiqueta vereda" : "etiqueta", "font-size": apretado ? 13 : enLaVereda ? 14 : 17 });
    const g = svg("g", { class: "auto" }, giro, numero, etiqueta);
    this.svg.append(g);
    return { p, carril, g, giro, etiqueta };
  }

  mover({ g, giro }, avance, carril, angulo) {
    const [x, y] = this.plano.punto(avance, carril);
    g.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    giro.setAttribute("transform", `rotate(${angulo + (this.plano.vertical ? 90 : 0)})`);
  }

  /** El texto va detrás del auto, que mira para adelante o, si vuelve, para atrás. En el teléfono, si la calle es
      angosta, va en la vereda: detrás del auto lo taparía un cartel. */
  etiquetar({ etiqueta, carril }, texto, vuelve) {
    const { vertical, escala, apretado, enLaVereda, centro, separacion } = this.plano;
    if (apretado) texto = texto.match(/\d+/)?.[0] ?? "";
    if (etiqueta.textContent !== texto) etiqueta.textContent = texto;
    const poner = (anclaje, x, y) => {
      etiqueta.setAttribute("text-anchor", anclaje);
      etiqueta.setAttribute("x", x);
      etiqueta.setAttribute("y", y);
    };
    const detras = (vuelve ? 1 : -1) * (escala * 27 + 9);
    if (!vertical) poner(vuelve ? "start" : "end", detras, 5);
    else if (!enLaVereda) poner("middle", 0, detras + (vuelve ? 10 : 0));
    else if (carril < centro) poner("end", -separacion / 2 - 16, 6);
    else poner("start", separacion / 2 + 16, 6);
  }

  /** Todos en la salida: lo que se ve antes de ejecutar. */
  estacionar() {
    this.autos.forEach((auto) => { this.mover(auto, LUGAR.salida, auto.carril, 0); });
    Object.keys(this.barreras).forEach((nombre) => this.levantar(nombre, 1));
    this.mostrarCuenta(0);
  }

  levantar(nombre, abierta) {
    const largo = entre(1, 0.06, abierta);
    this.barreras[nombre].setAttribute("transform", this.plano.vertical ? `scale(${largo} 1)` : `scale(1 ${largo})`);
  }

  mostrarCuenta(n) {
    this.cuenta.textContent = this.textos.cuenta(n);
    this.svg.classList.toggle("duplicada", n > 1);
  }

  cargar(guion) {
    this.guion = guion;
    this.dibujar(0);
  }

  /** Lleva la escena al milisegundo t. */
  dibujar(t) {
    const { guion, plano } = this;
    const paso = guion.total * 0.03;
    let estacionados = 0;
    for (const auto of this.autos) {
      const { tramos, esperas, resultado } = guion.autos.get(auto.p);
      const tramo = tramos.findLast((x) => t >= x.desde);
      let avance = LUGAR.salida;
      let carril = auto.carril;
      let angulo = 0;
      if (tramo) {
        const x = limitar((t - tramo.desde) / (tramo.hasta - tramo.desde), 0, 1);
        const vuelve = LUGAR[tramo.a] < LUGAR[tramo.de];
        avance = entre(LUGAR[tramo.de], LUGAR[tramo.a], suavizar(x));
        angulo = vuelve ? 180 * suavizar(limitar(x * 4, 0, 1)) : 0;
        // En el cruce y en el lugar, los carriles se juntan
        const apretado = plano.centro + (auto.carril - plano.centro) * Math.min(0.55, 1.1 / plano.cantidad);
        const junta = suavizar(limitar((avance - 0.5) / 0.15, 0, 1));
        carril = entre(auto.carril, this.ingenua ? apretado : plano.centro, junta);
        if (tramo.a === "bahia" && x === 1) estacionados++;
      }
      const espera = esperas.find((e) => t >= e.desde && t < e.hasta);
      const termino = t >= resultado;
      this.mover(auto, avance, carril, angulo);
      auto.g.setAttribute("class", `auto ${termino ? claseDe(auto.p) : ""} ${espera ? "frenado" : ""}`);
      const enBahia = tramo?.a === "bahia";
      const esperado = espera && Math.round(limitar(guion.reloj(t) - espera.llegadaReal, 0, espera.ms));
      this.etiquetar(auto, espera ? this.textos.espera(esperado) : termino && !enBahia ? this.textos.resultado(auto.p) : "", termino);
    }
    for (const nombre of Object.keys(this.barreras)) {
      const abierta = guion.cierres[nombre].reduce((minimo, [desde, hasta]) =>
        Math.min(minimo, t < hasta ? 1 - limitar((t - desde - paso) / paso, 0, 1) : limitar((t - hasta) / paso, 0, 1)), 1);
      this.levantar(nombre, suavizar(abierta));
    }
    this.mostrarCuenta(estacionados);
  }
}
