// El panel: el menú, ejecutar los casos y pasar de uno a otro. Cada parte de la pantalla está en su archivo.
import { enviar } from "./api.js";
import { anotarCarrera, filasVacias } from "./carreras.js";
import { CASOS } from "./casos.js";
import { copiarComoCurl, dibujarCartel, dibujarDetalle } from "./detalle.js";
import { $, conCodigo, crear, quiereMenosMovimiento } from "./dom.js";
import { MANUAL, actual, anotarEjecucion, caso, corrida, corridas, ejecutando, elegirCaso, idioma, peticionesALaVista, t, usarElOtroIdioma } from "./estado.js";
import { agregarCarril, dibujarCarriles, hayCarriles, terminarCarril, ubicarCarriles } from "./linea.js";
import { armarFormulario } from "./manual.js";
import { conectarMandos, detener, dibujarColores, dibujarEscena, dibujarMomentos, hayRepeticion, irAlMomento, marcarMomento, redibujarEscena, reproducir } from "./repeticion.js";
import { actualizarBase, base, dibujarConexion, dibujarTablas, vaciar } from "./tablas.js";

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
  dibujarConexion();
  dibujarColores();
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
  const diapositivas = caso()?.diapositivas;
  $("diapositiva").textContent = actual === MANUAL ? t.manual.para : diapositivas ? t.diapositivas(diapositivas) : "";
  $("esperado").hidden = actual === MANUAL;
  $("lista-esperado").replaceChildren(...(textos.esperado ?? []).map((texto) => crear("li", {}, texto)));
  if (actual === MANUAL) {
    if (!$("formulario")) $("accion").replaceChildren(armarFormulario(enviarManual, () => { if (!ejecutando) dibujarEscena(); }));
  } else {
    $("accion").replaceChildren(crear("button", { type: "button", class: "principal", disabled: ejecutando, onclick: () => ejecutar(caso()) },
      ejecutando ? t.ejecutando : t.ejecutar(actual)));
  }
}

// ---- ejecutar ----

function alSalir(p) {
  p.inicio = corrida().inicio;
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
  anotarEjecucion(valor);
  $("vaciar").disabled = valor;
  dibujarMenu();
  dibujarCaso();
}

/** Muestra una corrida que acaba de terminar y arranca su repetición. */
function estrenar() {
  dibujarTodoElCaso();
  if (corrida().resultado.error) return;
  $("repeticion").scrollIntoView({ block: "nearest", behavior: quiereMenosMovimiento() ? "auto" : "smooth" });
  if (!hayRepeticion() || quiereMenosMovimiento()) return;
  irAlMomento(0);
  reproducir();
}

async function ejecutar(c) {
  if (ejecutando) return;
  const nueva = { peticiones: [], filas: filasVacias() };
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

async function enviarManual({ pedido, copias }, boton) {
  if (ejecutando) return;
  const anteriores = peticionesALaVista();
  const nueva = { peticiones: [], anteriores, inicio: performance.now() };
  corridas.set(MANUAL, nueva);         // la escena muestra el último envío; la lista y las tablas acumulan
  detener();
  marcarEjecutando(true);
  boton.disabled = true;
  await Promise.all(Array.from({ length: copias }, (_, i) => mandar({ ...pedido, quien: ["manual", anteriores.length + i + 1] })));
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
  if (hayRepeticion()) marcarMomento();
  dibujarCartel();
  dibujarDetalle();
}

function irA(id) {
  elegirCaso(id);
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
  usarElOtroIdioma();
  $("formulario")?.remove();
  dibujarTextosFijos();
  dibujarTablas();
  seguirEnlace();
}

let anchoDibujado = innerWidth;
function alCambiarElAncho() {
  if (innerWidth === anchoDibujado) return;   // en el teléfono, esconder la barra también avisa
  anchoDibujado = innerWidth;
  if (hayCarriles()) ubicarCarriles();
  if (!ejecutando) redibujarEscena();
}

performance.setResourceTimingBufferSize(1000);
$("idioma").addEventListener("click", cambiarIdioma);
$("copiar").addEventListener("click", copiarComoCurl);
conectarMandos();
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
