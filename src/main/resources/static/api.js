// Llamadas a la API y medición de cada petición.

let serie = 0;

/**
 * Manda una petición y anota sus tiempos. alSalir recibe la petición apenas sale,
 * para que el panel la dibuje mientras está en curso.
 */
export async function enviar({ quien, ruta, clave, body, ventanaMs }, alSalir) {
  // El parámetro p hace única a la URL: permite encontrar esta petición en Resource Timing.
  let url = `${ruta}?p=${Date.now().toString(36)}${serie++}`;
  if (ventanaMs !== undefined) url += `&ventanaMs=${ventanaMs}`;
  const headers = { "Content-Type": "application/json" };
  if (clave) headers["Idempotency-Key"] = `"${clave}"`;

  const p = { quien, ruta, ventanaMs, headers, body, enCurso: true, pasos: [], t0: performance.now() };
  alSalir?.(p);
  try {
    const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
    p.cuerpo = await r.text();
    p.status = r.status;
    p.tipo = r.headers.get("Content-Type") ?? "";
    p.replay = r.headers.get("Idempotent-Replayed") === "true";
    p.serverTiming = r.headers.get("Server-Timing") ?? "";
    p.pasos = [...p.serverTiming.matchAll(/(\w+);dur=([\d.]+)/g)].map(([, nombre, ms]) => ({ nombre, ms: Number(ms) }));
  } catch (e) {
    p.status = 0;
    p.cuerpo = String(e);
  }
  const medida = performance.getEntriesByName(new URL(url, location.href).href).pop();
  p.envio = medida?.requestStart || p.t0;       // antes de esto estaba en la cola del navegador
  p.fin = medida?.responseEnd || performance.now();
  p.enCurso = false;
  return p;
}

export async function leerBase() {
  const r = await fetch("/demo/estado", { cache: "no-store" });
  if (!r.ok) throw new Error(`GET /demo/estado: ${r.status}`);
  return r.json();
}

export async function vaciarBase() {
  const r = await fetch("/demo/reset", { method: "POST" });
  if (!r.ok) throw new Error(`POST /demo/reset: ${r.status}`);
}

// Por debajo de esto no es una espera, sino lo que tarda la consulta.
const ESPERA_MINIMA_MS = 8;

export const esEspera = ({ nombre, ms }) => (nombre === "clave" || nombre === "conductor") && ms >= ESPERA_MINIMA_MS;

export const msEsperando = (p) => Math.round(p.pasos.filter(esEspera).reduce((total, paso) => total + paso.ms, 0));

/** Un lock que venció corta la transacción antes de informar cuánto duró su paso. */
export const vencioElLock = (p) => p.status === 409 && !p.pasos.some((paso) => paso.nombre === "verificar");

/** Divide la petición en tramos de espera y de trabajo, en orden. */
export function tramos(p) {
  const lista = [];
  const agregar = (espera, ms) => {
    const ultimo = lista.at(-1);
    if (ultimo?.espera === espera) ultimo.ms += ms;
    else if (ms > 0) lista.push({ espera, ms });
  };
  p.pasos.forEach((paso) => agregar(esEspera(paso), paso.ms));
  const medido = p.pasos.reduce((total, paso) => total + paso.ms, 0);
  agregar(vencioElLock(p), Math.max(0, p.fin - p.envio - medido));
  return lista;
}
