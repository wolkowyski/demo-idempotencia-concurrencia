// Ayudas para armar elementos.

export const $ = (id) => document.getElementById(id);

export function crear(etiqueta, atributos = {}, ...hijos) {
  const e = document.createElement(etiqueta);
  for (const [nombre, valor] of Object.entries(atributos)) {
    if (nombre.startsWith("on")) e.addEventListener(nombre.slice(2), valor);
    else if (valor !== undefined && valor !== false) e.setAttribute(nombre, valor === true ? "" : valor);
  }
  e.append(...hijos.filter((h) => h !== undefined && h !== false));
  return e;
}

/** Un símbolo de los que define index.html. */
export function simbolo(id, vista = "0 0 16 16") {
  const plantilla = document.createElement("template");
  plantilla.innerHTML = `<svg viewBox="${vista}" aria-hidden="true"><use href="#${id}"/></svg>`;
  return plantilla.content.firstChild;
}

/** Convierte `lo que va entre acentos graves` en <code>. */
export const conCodigo = (texto) => texto.split("`").map((parte, i) => (i % 2 ? crear("code", {}, parte) : parte));

export const quiereMenosMovimiento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
