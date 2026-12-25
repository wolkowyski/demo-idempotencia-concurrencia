import { enviar, leerBase, vaciarBase, tramos, msEsperando, esEspera, vencioElLock } from "./api.js";
import { CASOS, CARRERAS, FECHA, SEPARACIONES_MS } from "./casos.js";
import { Escena, armarGuion, claseDe } from "./escena.js";
import { TEXTOS } from "./textos.js";

const MANUAL = "manual";
const FILAS_POR_TABLA = 8;
const PASOS_DEL_CABEZAL = 1000;

const SQL = {
  clave: "INSERT INTO idempotency_records … ON CONFLICT (clave) DO NOTHING",
  conductor: "SELECT id FROM conductores … FOR UPDATE",
  verificar: "SELECT EXISTS (SELECT 1 FROM reservas …)",
  crear: "INSERT INTO reservas …",
  guardar: "UPDATE idempotency_records SET respuesta = …",
};
const PASOS_CORREGIDA = ["clave", "conductor", "verificar", "pausa", "crear", "guardar"];
const PASOS_INGENUA = ["verificar", "pausa", "crear"];

// ---- estado ----

let idioma = leerIdioma();
let t = TEXTOS[idioma];
let actual = CASOS[0].id;              // id del caso, o MANUAL
let ejecutando = false;
let base = { reservas: [], reservasIngenuas: [], claves: [] };
let filasVistas = new Set();
let escena;                            // la calle del caso en pantalla
let repeticion;                        // { guion, ms, cuadro }: por dónde va la cámara lenta
const corridas = new Map();            // última corrida de cada caso: { peticiones, inicio, filas, resultado, elegida }
const carriles = new Map();            // petición → sus elementos en la línea de tiempo

const corrida = () => corridas.get(actual);
const caso = () => CASOS.find((c) => c.id === actual);
const quiereMenosMovimiento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---- ayudas para armar elementos ----

const $ = (id) => document.getElementById(id);

function crear(etiqueta, atributos = {}, ...hijos) {
  const e = document.createElement(etiqueta);
  for (const [nombre, valor] of Object.entries(atributos)) {
    if (nombre.startsWith("on")) e.addEventListener(nombre.slice(2), valor);
    else if (valor !== undefined && valor !== false) e.setAttribute(nombre, valor === true ? "" : valor);
  }
  e.append(...hijos.filter((h) => h !== undefined && h !== false));
  return e;
}

/** Un símbolo de los que define index.html. */
function simbolo(id, vista = "0 0 16 16") {
  const plantilla = document.createElement("template");
  plantilla.innerHTML = `<svg viewBox="${vista}" aria-hidden="true"><use href="#${id}"/></svg>`;
  return plantilla.content.firstChild;
}

/** Convierte `lo que va entre acentos graves` en <code>. */
const conCodigo = (texto) => texto.split("`").map((parte, i) => (i % 2 ? crear("code", {}, parte) : parte));

const nombreDe = ([tipo, n]) => t.quien[tipo](n);
const nombreDeVarios = (quienes) => (quienes.length === 1 ? nombreDe(quienes[0]) : t.varios[quienes[0][0]](quienes.map(([, n]) => n).sort((a, b) => a - b)));

function leerIdioma() {
  try {
    const guardado = localStorage.getItem("idioma");
    if (guardado in TEXTOS) return guardado;
  } catch { /* sin almacenamiento: se usa el del navegador */ }
  return navigator.language.startsWith("es") ? "es" : "en";
}

// ---- menú y encabezado ----

function dibujarTextosFijos() {
  document.documentElement.lang = idioma;
  document.title = t.titulo;
  document.querySelectorAll("[data-t]").forEach((e) => {
    e.textContent = e.dataset.t.split(".").reduce((textos, clave) => textos[clave], t);
  });
  $("idioma").textContent = t.otroIdioma;
  $("idioma").lang = idioma === "es" ? "en" : "es";
  $("copiar").textContent = t.copiar;
  $("menu").setAttribute("aria-label", t.menu.nombre);
  $("cabezal").setAttribute("aria-label", t.repeticion.cabezal);
  $("api").textContent = t.sinApi;
}

function dibujarMenu() {
  const enlace = (c) => {
    const tipo = corridas.get(c.id)?.resultado?.tipo;
    return crear("li", {}, crear("a", {
      href: `#caso-${c.id}`, class: tipo, "aria-current": c.id === actual ? "page" : undefined, title: tipo && t.menu.estado[tipo],
    }, crear("span", { class: "numero" }, String(c.id)), crear("span", { class: "nombre" }, t.casos[c.id].menu)));
  };
  const grupo = (nombre) => crear("div", { class: "grupo" }, crear("h2", {}, t.menu[nombre]),
    crear("ol", {}, ...CASOS.filter((c) => c.grupo === nombre).map(enlace)));
  $("menu").replaceChildren(grupo("reintentos"), grupo("carreras"), crear("div", { class: "sueltos" },
    crear("a", { href: "#manual", "aria-current": actual === MANUAL ? "page" : undefined }, t.menu.manual),
    crear("button", { type: "button", id: "todos", onclick: ejecutarTodos, disabled: ejecutando }, t.menu.todos)));
}

function dibujarCaso() {
  const textos = actual === MANUAL ? t.manual : t.casos[actual];
  document.body.classList.toggle("a-mano", actual === MANUAL);
  $("caso-titulo").textContent = textos.titulo;
  $("caso-texto").replaceChildren(...conCodigo(textos.texto));
  if (actual === MANUAL) {
    if (!$("formulario")) $("accion").replaceChildren(armarFormulario());
  } else {
    $("accion").replaceChildren(crear("button", { type: "button", class: "principal", disabled: ejecutando, onclick: () => ejecutar(caso()) },
      ejecutando ? t.ejecutando : t.ejecutar(actual)));
  }
}

// ---- la repetición en cámara lenta ----

function dibujarEscena() {
  detener();
  repeticion = undefined;
  const c = corrida();
  const porCarreras = caso()?.porCarreras;
  $("escena").hidden = Boolean(porCarreras);
  $("carreras").hidden = !porCarreras;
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
const previa = () => (actual === MANUAL ? [{ quien: ["manual", (corrida()?.enviadas ?? 0) + 1], ruta: $("ruta-manual").value }]
  : caso().previa.map((quien) => ({ quien, ruta: caso().ruta })));

const duracionEnPantalla = () => Math.min(12000, Math.max(4500, 4000 + repeticion.guion.total * 16));

function irAlMomento(ms) {
  const { guion } = repeticion;
  repeticion.ms = Math.min(guion.total, Math.max(0, ms));
  escena.dibujar(repeticion.ms);
  $("cabezal").value = Math.round((repeticion.ms / guion.total) * PASOS_DEL_CABEZAL);
  $("reloj").textContent = `${Math.round(guion.reloj(repeticion.ms))} ms`;
  marcarMomento();
  marcarAhora();
  dibujarBotonDeReproducir();
}

function reproducir() {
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

function detener() {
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

function dibujarMomentos() {
  $("momentos").hidden = !repeticion;
  $("lista-momentos").replaceChildren(...(repeticion?.guion.momentos ?? []).map((momento) =>
    crear("li", {}, crear("button", { type: "button", onclick: () => { detener(); irAlMomento(momento.t + repeticion.guion.total * 0.05); } },
      crear("b", {}, `${Math.round(momento.ms)} ms`), crear("span", {}, fraseDe(momento))))));
}

function marcarMomento() {
  const { guion, ms } = repeticion;
  const indice = guion.momentos.findLastIndex((m) => m.t <= ms);
  $("subtitulo").textContent = indice < 0 ? t.repeticion.salen : fraseDe(guion.momentos[indice]);
  [...$("lista-momentos").querySelectorAll("button")].forEach((boton, i) => {
    boton.classList.toggle("futuro", i > indice);
    if (i === indice) boton.setAttribute("aria-current", "step");
    else boton.removeAttribute("aria-current");
  });
}

// ---- caso 6 ----

function dibujarCarreras() {
  const filas = corrida()?.filas ?? [...SEPARACIONES_MS, 0].map(() => []);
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

function anotarCarrera(filas, fila, reservas) {
  filas[fila].push(reservas);
  const [, casillas, cuenta] = $("carreras").children[fila].children;
  casillas.children[filas[fila].length - 1].replaceWith(casilla(reservas));
  cuenta.textContent = cuantasDobles(filas[fila]);
}

// ---- la línea de tiempo ----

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

function agregarCarril(p) {
  const via = crear("span", { class: "via" });
  const llegada = crear("span", { class: "llegada" });
  const carril = crear("button", { type: "button", class: "carril", onclick: () => elegirPeticion(p) },
    crear("span", { class: "quien" }, nombreDe(p.quien)), via, llegada);
  carriles.set(p, { carril, via, llegada });
  $("ahora").before(carril);
  terminarCarril(p);
}

/** Lo que cambia una sola vez, cuando llega la respuesta. */
function terminarCarril(p) {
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
function ubicarCarriles() {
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
function marcarAhora() {
  const via = carriles.values().next().value?.via;
  $("ahora").hidden = !via || !repeticion;
  if (!via || !repeticion) return;
  const x = repeticion.guion.reloj(repeticion.ms) / escalaDeCarriles();
  $("ahora").style.transform = `translateX(${via.offsetLeft + x * via.clientWidth}px)`;
}

function dibujarCarriles() {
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

// ---- resultado ----

function dibujarCartel() {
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
      crear("span", {}, t.pruebas[x.texto](...x.valores)))))));
}

function finalDe(p) {
  if (p.status === 201) return p.replay ? "replay" : p.ruta.includes("ingenuo") ? "ingenua" : "creada";
  if (vencioElLock(p)) return "vencido";
  if (p.status === 400) return "antes";
  return p.status in t.recorrido.final ? p.status : "error";
}

function dibujarDetalle() {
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

  const cabeceras = Object.entries(p.headers).map(([nombre, valor]) => `${nombre}: ${valor}`).join("\n");
  $("pedido").textContent = `POST ${rutaDe(p)}\n${cabeceras}\n\n${JSON.stringify(p.body, null, 2)}`;
  const respuesta = p.status === 0 ? [p.cuerpo] : [
    `HTTP ${p.status}`, `Content-Type: ${p.tipo}`,
    p.status === 201 && `Idempotent-Replayed: ${p.replay}`,
    p.serverTiming && `Server-Timing: ${p.serverTiming}`,
    `\n${jsonLegible(p.cuerpo)}`,
  ];
  $("respuesta").textContent = respuesta.filter(Boolean).join("\n");
  $("copiar").textContent = t.copiar;
}

const rutaDe = (p) => p.ruta + (p.ventanaMs === undefined ? "" : `?ventanaMs=${p.ventanaMs}`);

function jsonLegible(texto) {
  try { return JSON.stringify(JSON.parse(texto), null, 2); } catch { return texto; }
}

function elegirPeticion(p) {
  corrida().elegida = p;
  carriles.forEach(({ carril }, peticion) => carril.setAttribute("aria-pressed", peticion === p));
  dibujarDetalle();
}

async function copiarComoCurl() {
  const p = corrida()?.elegida;
  if (!p) return;
  const cabeceras = Object.entries(p.headers).map(([nombre, valor]) => ` -H '${nombre}: ${valor}'`).join("");
  const cuerpo = JSON.stringify(p.body).replaceAll("'", "'\\''");
  await navigator.clipboard.writeText(`curl -i -X POST '${location.origin}${rutaDe(p)}'${cabeceras} -d '${cuerpo}'`);
  $("copiar").textContent = t.copiado;
}

// ---- tablas ----

function dibujarTablas() {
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
      [["clave", "clave"], ["hash", "hash"], ["status_http", "status"]], (f) => f.clave));
}

async function actualizarBase() {
  try {
    const nueva = await leerBase();
    $("api").hidden = true;
    if (JSON.stringify(nueva) !== JSON.stringify(base)) {
      base = nueva;
      dibujarTablas();
    }
  } catch (e) {
    $("api").hidden = false;
    throw e;
  }
}

async function vaciar() {
  await vaciarBase();
  filasVistas = new Set();
  await actualizarBase();
}

// ---- ejecutar ----

function alSalir(p) {
  corrida().peticiones.push(p);
  if (corrida().peticiones.length === 1) {
    dibujarCarriles();
    return;
  }
  agregarCarril(p);
  if (corrida().peticiones.filter((x) => x.enCurso).length === 1) ubicarCarriles();
}

async function mandar(pedido) {
  const p = await enviar(pedido, alSalir);
  terminarCarril(p);
  ubicarCarriles();
  return p;
}

function marcarEjecutando(valor) {
  ejecutando = valor;
  $("vaciar").disabled = valor;
  dibujarMenu();
  dibujarCaso();
}

/** Muestra una corrida que acaba de terminar y arranca su repetición. */
function estrenar() {
  dibujarTodoElCaso();
  if (corrida().resultado.error) return;
  $("repeticion").scrollIntoView({ block: "nearest", behavior: quiereMenosMovimiento() ? "auto" : "smooth" });
  if (!repeticion || quiereMenosMovimiento()) return;
  irAlMomento(0);
  reproducir();
}

async function ejecutar(c) {
  if (ejecutando) return;
  const nueva = { peticiones: [], filas: [...SEPARACIONES_MS, 0].map(() => []) };
  corridas.set(c.id, nueva);
  marcarEjecutando(true);
  dibujarTodoElCaso();
  try {
    await vaciar();
    performance.clearResourceTimings();
    nueva.inicio = performance.now();
    await (c.porCarreras ? c.correr(enviar, (fila, reservas) => anotarCarrera(nueva.filas, fila, reservas)) : c.correr(mandar));
    await actualizarBase();
    nueva.resultado = c.medir(nueva.peticiones, base, nueva.filas);
    nueva.elegida = nueva.resultado.destacada;
  } catch (e) {
    nueva.resultado = { tipo: "falla", error: e.message, pruebas: [] };
  }
  marcarEjecutando(false);
  estrenar();
}

async function ejecutarTodos() {
  for (const c of CASOS) {
    irA(c.id);
    await ejecutar(c);
    if (corridas.get(c.id).resultado.error) return;
  }
}

// ---- petición manual ----

function armarFormulario() {
  const campo = (id, texto, clase, control) => crear("div", { class: clase }, crear("label", { for: id }, texto), control);
  const entrada = (id, valor, atributos = {}) => crear("input", { id, name: id, value: valor, autocomplete: "off", ...atributos });
  const numero = (id, valor, min, max) => entrada(id, valor, { type: "number", min, max, required: true });
  const m = t.manual;
  const clave = entrada("clave", "prueba-001");
  return crear("form", { id: "formulario", class: "formulario", onsubmit: enviarManual },
    campo("ruta-manual", m.ruta, "ancho", crear("select", { id: "ruta-manual", name: "ruta", onchange: () => { if (!ejecutando) dibujarEscena(); } },
      crear("option", { value: "/reservas" }, m.corregida), crear("option", { value: "/ingenuo/reservas" }, m.ingenua))),
    campo("clave", m.clave, "ancho", crear("div", { class: "junto" }, clave,
      crear("button", { type: "button", onclick: () => { clave.value = crypto.randomUUID(); } }, m.nueva))),
    campo("cliente", m.cliente, "", numero("cliente", 42)),
    campo("conductor", m.conductor, "", numero("conductor", 7)),
    campo("fecha", m.fecha, "medio", entrada("fecha", FECHA, { required: true })),
    campo("copias", m.copias, "", numero("copias", 1, 1, 10)),
    campo("pausa", m.pausa, "medio", numero("pausa", 300, 0, 2000)),
    crear("div", { class: "todo" }, crear("button", { type: "submit", class: "principal" }, m.enviar)));
}

async function enviarManual(evento) {
  evento.preventDefault();
  if (ejecutando) return;
  const datos = Object.fromEntries(new FormData(evento.target));
  const pedido = {
    ruta: datos.ruta, clave: datos.clave, ventanaMs: Number(datos.pausa),
    body: { clienteId: Number(datos.cliente), conductorId: Number(datos.conductor), fechaHora: datos.fecha },
  };
  const enviadas = corrida()?.enviadas ?? 0;
  const nueva = { peticiones: [], enviadas, inicio: performance.now() };
  corridas.set(MANUAL, nueva);         // la escena muestra el último envío; las tablas acumulan
  detener();
  marcarEjecutando(true);
  const boton = evento.target.querySelector("[type=submit]");
  boton.disabled = true;
  await Promise.all(Array.from({ length: Number(datos.copias) }, () => mandar({ ...pedido, quien: ["manual", ++nueva.enviadas] })));
  nueva.resultado = {};                // sin cartel: acá nadie dice qué tenía que pasar
  nueva.elegida = nueva.peticiones[0];
  boton.disabled = false;
  marcarEjecutando(false);
  estrenar();
  await actualizarBase().catch(() => { /* el aviso de la API ya quedó a la vista */ });
}

// ---- navegación ----

function dibujarTodoElCaso() {
  dibujarCaso();
  dibujarCarriles();
  dibujarEscena();
  dibujarMomentos();
  if (repeticion) marcarMomento();
  dibujarCartel();
  dibujarDetalle();
}

function irA(id) {
  actual = id;
  history.replaceState(null, "", id === MANUAL ? "#manual" : `#caso-${id}`);
  dibujarMenu();
  dibujarTodoElCaso();
}

function seguirEnlace() {
  if (ejecutando) return irA(actual);  // cambiar de caso a mitad de una corrida la dejaría sin pantalla
  const pedido = location.hash === "#manual" ? MANUAL : Number(location.hash.replace("#caso-", ""));
  irA(pedido === MANUAL || CASOS.some((c) => c.id === pedido) ? pedido : CASOS[0].id);
}

function cambiarIdioma() {
  idioma = idioma === "es" ? "en" : "es";
  t = TEXTOS[idioma];
  try { localStorage.setItem("idioma", idioma); } catch { /* queda para esta visita */ }
  $("formulario")?.remove();
  dibujarTextosFijos();
  dibujarTablas();
  seguirEnlace();
}

let anchoDibujado = innerWidth;
function alCambiarElAncho() {
  if (innerWidth === anchoDibujado) return;   // en el teléfono, esconder la barra también avisa
  anchoDibujado = innerWidth;
  if (carriles.size > 0) ubicarCarriles();
  if (ejecutando) return;
  const ms = repeticion?.ms;
  dibujarEscena();
  if (repeticion) irAlMomento(ms);
}

performance.setResourceTimingBufferSize(1000);
$("idioma").addEventListener("click", cambiarIdioma);
$("copiar").addEventListener("click", copiarComoCurl);
$("reproducir").addEventListener("click", () => (repeticion.cuadro ? detener() : reproducir()));
$("cabezal").addEventListener("input", (e) => {
  detener();
  irAlMomento((e.target.value / PASOS_DEL_CABEZAL) * repeticion.guion.total);
});
$("vaciar").addEventListener("click", () => {
  corridas.clear();
  vaciar().catch(() => {});
  irA(actual);
});
window.addEventListener("hashchange", seguirEnlace);
window.addEventListener("resize", alCambiarElAncho);

dibujarTextosFijos();
dibujarTablas();
seguirEnlace();
actualizarBase().catch(() => {});
setInterval(() => { if (!ejecutando && !document.hidden) actualizarBase().catch(() => {}); }, 4000);
