// El formulario para armar cualquier otra petición.
import { FECHA } from "./casos.js";
import { crear } from "./dom.js";
import { t } from "./estado.js";

export function armarFormulario(alEnviar, alCambiarLaRuta) {
  const campo = (id, texto, clase, control) => crear("div", { class: clase }, crear("label", { for: id }, texto), control);
  const entrada = (id, valor, atributos = {}) => crear("input", { id, name: id, value: valor, autocomplete: "off", ...atributos });
  const numero = (id, valor, min, max) => entrada(id, valor, { type: "number", min, max, required: true });
  const m = t.manual;
  const clave = entrada("clave", "prueba-001");
  return crear("form", { id: "formulario", class: "formulario", onsubmit: (evento) => {
    evento.preventDefault();
    alEnviar(leerFormulario(evento.target), evento.target.querySelector("[type=submit]"));
  } },
    campo("ruta-manual", m.ruta, "ancho", crear("select", { id: "ruta-manual", name: "ruta", onchange: alCambiarLaRuta },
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

function leerFormulario(formulario) {
  const datos = Object.fromEntries(new FormData(formulario));
  return {
    copias: Number(datos.copias),
    pedido: {
      ruta: datos.ruta, clave: datos.clave, ventanaMs: Number(datos.pausa),
      body: { clienteId: Number(datos.cliente), conductorId: Number(datos.conductor), fechaHora: datos.fecha },
    },
  };
}
