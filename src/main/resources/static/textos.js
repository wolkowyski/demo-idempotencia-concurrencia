// Textos del panel en español y en inglés. Lo que va entre `acentos graves` se muestra como código.
// Los valores que cambian con cada corrida llegan como argumentos, ya medidos en casos.js.

const lista = (estados) => estados.join(" / ");

/** [1, 3, 4, 5, 6] → "1 y 3 a 6". Los números llegan ordenados. */
function enumerar(ns, y, hasta) {
  const grupos = [];
  for (const n of ns) {
    if (grupos.at(-1)?.at(-1) === n - 1) grupos.at(-1).push(n);
    else grupos.push([n]);
  }
  const partes = grupos.flatMap((g) => (g.length > 2 ? [`${g[0]} ${hasta} ${g.at(-1)}`] : g));
  return partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(", ")} ${y} ${partes.at(-1)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const es = {
  otroIdioma: "English",
  titulo: "Idempotencia y control de concurrencia",
  credito: "Demo del TP de Investigación · Grupo 2 · Temas 9 y 10 · POST /reservas",
  conexion: { conectando: "Conectando", conectada: "API conectada", caida: "La API no responde" },
  vaciar: "Vaciar tablas",
  sinApi: "La API no responde. Levantala con docker compose up --wait",
  menu: {
    nombre: "Casos",
    reintentos: "Reintentos", carreras: "Carreras",
    todos: "Ejecutar los seis",
    manual: "Probar a mano",
    estado: { ok: "cumplió lo esperado", bug: "reprodujo el bug", falla: "no cumplió lo esperado" },
  },
  diapositivas: (ns) => (ns.length > 1 ? `Diapositivas ${enumerar(ns, "y", "a")}` : `Diapositiva ${ns[0]}`),
  esperamos: "Qué esperamos",
  ejecutar: (n) => `Ejecutar caso ${n}`,
  ejecutando: "Ejecutando",
  escena: {
    con: { clave: ["UNIQUE (clave)", "una vez por clave"], conductor: ["FOR UPDATE", "uno por vez"] },
    sin: { clave: ["sin UNIQUE", "no mira la clave"], conductor: ["sin FOR UPDATE", "no espera nadie"] },
    conductor: (n) => `Conductor ${n}`, horario: (dia, mes, hora) => `${dia}/${mes} a las ${hora}`,
    cuenta: (n) => (n === 1 ? "1 reserva" : `${n} reservas`), espera: (ms) => `espera ${ms} ms`, copia: "201, copia",
  },
  colores: { creada: "creó la reserva", replay: "replay: respuesta guardada", rechazada: "rechazada (400, 404, 409 o 422)" },
  repeticion: {
    antes: "Cada auto es una petición y el lugar para estacionar es el conductor a esa hora. Ejecutá el caso para verlos salir.",
    enVivo: "Pasa tan rápido que no se alcanza a ver. Ahora viene en cámara lenta.",
    salen: "Salen las peticiones.",
    deNuevo: "Ver de nuevo", seguir: "Seguir", pausar: "Pausar", cabezal: "Momento de la corrida",
    velocidad: (veces) => `${veces} veces más lento`,
  },
  varios: {
    intento: (ns) => `Los intentos ${enumerar(ns, "y", "a")}`, cliente: (ns) => `Los clientes ${enumerar(ns, "y", "a")}`,
    manual: (ns) => `Las peticiones ${enumerar(ns, "y", "a")}`, original: () => "Las dos peticiones", reuso: () => "Las dos peticiones",
  },
  momentos: {
    titulo: "Paso a paso",
    guardaClave: (q, varios) => (varios ? `${q} guardan cada uno su clave.` : `${q} guarda la clave.`),
    esperaClave: (q, varios) => (varios ? `${q} encuentran la clave en uso y esperan.` : `${q} encuentra la clave en uso y espera.`),
    bloquea: (q) => `${q} bloquea al conductor. Nadie más entra al cruce.`,
    esperaConductor: (q, varios) => (varios ? `${q} esperan: el conductor está bloqueado.` : `${q} espera: el conductor está bloqueado.`),
    libreIngenua: (q, varios) => (varios ? `${q} preguntan si está libre, y la respuesta siempre es sí.` : `${q} pregunta si está libre. Sí.`),
    crea: (q) => `${q} crea la reserva. Con el commit se levanta la barrera.`,
    creaIngenua: (q) => `${q} crea la reserva.`,
    duplica: (q) => `${q} crea otra, en el mismo lugar.`,
    copia: (q, varios) => (varios ? `${q} se llevan una copia de la respuesta guardada.` : `${q} se lleva una copia de la respuesta guardada.`),
    error409: (q, varios) => (varios ? `${q} preguntan y está ocupado: 409.` : `${q} pregunta y está ocupado: 409.`),
    error422: (q) => `${q}: esa clave ya es de otro pedido, 422.`,
    error404: (q) => `${q}: ese conductor no existe, 404.`,
    rechaza: (q, varios) => (varios ? `${q} vuelven sin reserva.` : `${q} vuelve sin reserva.`),
  },
  ruta: {
    titulo: "La misma corrida, a escala", texto: "Cuánto trabajó y cuánto esperó cada petición. Tocá una para ver qué hizo la API con ella.",
    respondidas: (n, total) => `${n} de ${total} ${total === 1 ? "respondida" : "respondidas"}`,
  },
  leyenda: { trabajo: "la API trabaja", espera: "espera a otra petición", cola: "en la cola del navegador" },
  quien: {
    intento: (n) => `Intento ${n}`, cliente: (n) => `Cliente ${n}`, original: () => "Pedido original",
    reuso: () => "Clave reusada", manual: (n) => `Petición ${n}`,
  },
  llegada: {
    enCurso: "en curso", creada: "creó la reserva", replay: "respuesta guardada", sinRespuesta: "sin respuesta",
    ms: (ms) => `${ms} ms`, espero: (ms, total) => `esperó ${ms} de ${total} ms`,
  },
  carreras: {
    fila: (ms) => (ms === 0 ? "Ingenua, juntas" : `Ingenua, a ${ms} ms`), corregida: "Corregida, juntas",
    dobles: (n, total) => `${n} de ${total} dobles`,
    explicacion: "Cada lugar es una carrera por un horario distinto. Dos autos en el mismo lugar son dos reservas para el mismo conductor.",
  },
  casos: {
    1: {
      menu: "Reintentos seguidos",
      titulo: "El cliente reintenta diez veces",
      texto: "Manda la reserva, no le llega la respuesta y prueba de nuevo, siempre con la misma `Idempotency-Key`. Sin esa clave, cada intento crearía otra reserva o chocaría con la que hizo él mismo.",
      esperado: ["1 sola reserva en la base.", "La 1ª petición crea la reserva (201).", "Las otras 9 reciben la respuesta guardada (replay)."],
      cartel: (d) => `${d.reservas} reserva para 10 intentos`,
      relato: (d) => `El primer intento tardó ${d.primera} ms. Los otros nueve, ${d.reintento} ms en promedio: la API encontró la clave y devolvió la respuesta guardada sin volver a reservar.`,
    },
    2: {
      menu: "Reintentos a la vez",
      titulo: "Los diez intentos llegan juntos",
      texto: "Un proxy que reenvía o un cliente impaciente mandan lo mismo en paralelo. Buscar la clave antes de guardarla no alcanza, porque ninguno la encontraría. La API la inserta directamente y el `UNIQUE (clave)` hace esperar a los demás.",
      esperado: ["1 sola reserva en la base.", "Solo 1 petición crea; las demás hacen replay."],
      cartel: (d) => `${d.reservas} reserva para 10 intentos simultáneos`,
      relato: (d, quien) => `${quien(d.primera)} guardó la clave. Otros ${d.esperaron} esperaron su commit, hasta ${d.espera} ms, y recibieron la misma respuesta.`
        + (d.enCola > 0 ? ` Los ${d.enCola} restantes ni llegaron a competir: el navegador abre 6 conexiones a la vez y salieron después.` : ""),
    },
    3: {
      menu: "Misma clave, otro pedido",
      titulo: "La clave se reusa para otro viaje",
      texto: "El cliente manda la clave de una reserva ya hecha, pero ahora pide al conductor 6 en lugar del 3. Si la API le devolviera la respuesta guardada, creería que reservó al 6.",
      esperado: ["La original crea la reserva (201).", "El reuso devuelve 422 Unprocessable Content.", "No se crea ninguna reserva para el conductor 6."],
      cartel: (d) => `Rechazada con ${d.status}`,
      relato: () => "Junto con la clave se guarda el SHA-256 del pedido. El del conductor 6 da otro hash, así que la API sabe que no es un reintento.",
    },
    4: {
      menu: "Versión ingenua",
      titulo: "Dos clientes piden al mismo conductor",
      texto: "Van a `/ingenuo/reservas`, que pregunta si el conductor está libre y después inserta. Corre dentro de una transacción, pero en `READ COMMITTED` las dos pueden preguntar antes de que alguna inserte.",
      esperado: ["Los dos reciben 201.", "Quedan 2 reservas para el mismo conductor: el bug de doble asignación."],
      cartel: (d) => `${d.reservas} reservas para el mismo conductor y horario`,
      relato: () => "Ninguna esperó a la otra. Las dos leyeron \"libre\", las dos insertaron y las dos recibieron un 201: ningún cliente se entera del problema.",
    },
    5: {
      menu: "Versión corregida",
      titulo: "La misma carrera, con bloqueo",
      texto: "Ahora van a `/reservas`. `SELECT … FOR UPDATE` bloquea la fila del conductor y deja pasar de a una. Cada cliente usa su propia clave, porque son dos pedidos distintos.",
      esperado: ["Uno recibe 201.", "El otro recibe 409 Conflict: conductor ocupado.", "1 sola reserva en la base."],
      cartel: (d) => `${d.reservas} reserva y un rechazo a tiempo`,
      relato: (d, quien) => `${quien(d.primera)} bloqueó al conductor. ${quien(d.rechazada)} esperó ${d.espera} ms y, cuando pudo preguntar, la reserva ya estaba: 409.`,
    },
    6: {
      menu: "Sin la pausa",
      titulo: "¿Y si nadie agranda la ventana?",
      texto: "En los casos 4 y 5 la API espera 300 ms entre preguntar e insertar, para que la carrera se vea siempre. Acá no hay pausa. Son 20 carreras por fila, y en cada fila la segunda petición sale un poco más tarde.",
      esperado: ["La ingenua duplica cuando las dos llegan casi juntas.", "La corregida, nunca: 20 carreras y 20 reservas."],
      cartel: (d) => `La ingenua duplicó en ${d.ingenua} de ${d.total} carreras`,
      relato: (d) => (d.ingenua > 0
        ? "La corregida, en ninguna. Sin la pausa, el bug depende de que las dos peticiones lleguen casi juntas. Por eso una prueba con un solo usuario no lo encuentra."
        : "En esta corrida ninguna carrera coincidió. El bug sigue ahí: volvé a ejecutarla."),
    },
  },
  falla: { cartel: "El resultado no es el esperado", relato: "Revisá las comprobaciones y los logs con `docker compose logs app`." },
  error: { cartel: "No se pudo ejecutar el caso", relato: (mensaje) => `${mensaje}. Comprobá que la API esté levantada y probá de nuevo.` },
  esperado: (valor) => `(esperado ${[valor].flat().join(" y ")})`,
  pruebas: {
    reservas: (conductor, n) => `Reservas del conductor ${conductor} en la base: ${n}`,
    respuestas: (nuevas, guardadas) => `Respuestas: ${nuevas} nueva y ${guardadas} guardadas`,
    iguales: (si) => (si ? "Los diez cuerpos de respuesta son idénticos" : "Los cuerpos de respuesta difieren"),
    estados: (estados) => `Respuestas: ${lista(estados)}`,
    dobles: (n, total) => `Dobles reservas de la versión corregida: ${n} de ${total}`,
  },
  recorrido: {
    titulo: (quien) => `Qué hizo la API con: ${quien}`,
    pasos: {
      clave: "Registrar la clave", conductor: "Bloquear al conductor", verificar: "¿Está libre?",
      pausa: "Pausa de la demo", crear: "Crear la reserva", guardar: "Guardar la respuesta",
    },
    tardo: (ms) => `${ms} ms`, espero: (ms) => `esperó ${ms} ms`, noLlego: "no llegó", noHizoFalta: "no hizo falta",
    final: {
      creada: "Commit: la reserva y la respuesta quedan guardadas juntas.",
      ingenua: "Commit, sin saber si otra transacción hizo lo mismo.",
      replay: "La clave ya estaba, con el mismo pedido: devuelve la respuesta guardada.",
      422: "La clave ya estaba, con otro pedido.",
      404: "El conductor no existe. El rollback libera la clave.",
      409: "Ya hay una reserva en ese horario. El rollback libera la clave.",
      vencido: "Se venció la espera del lock. El rollback libera la clave.",
      antes: "La API la rechazó antes de abrir la transacción.",
      error: "La petición falló.",
    },
  },
  mensaje: "Petición y respuesta",
  copiar: "Copiar como curl", copiado: "Copiado",
  base: {
    titulo: "Tablas",
    texto: "Lo que quedó en PostgreSQL. Cada caso empieza vaciándolas.",
    reservas: "`UNIQUE (conductor_id, fecha_hora)`", reservasIngenuas: "Sin `UNIQUE`", claves: "`UNIQUE (clave)`. El hash es el SHA-256 del pedido, sus primeros 10 dígitos.",
    sinFilas: "Sin filas", mas: (n) => `y ${n} más`,
    dobles: (n) => (n === 1 ? "1 doble reserva" : `${n} dobles reservas`),
  },
  manual: {
    para: "Para las preguntas del coloquio",
    titulo: "Armá tu propia petición",
    texto: "Las tablas no se vacían solas, así que cada petición encuentra lo que dejaron las anteriores. Probá repetir el mismo envío (replay), cambiar el conductor sin cambiar la clave (422), mandarla sin clave (400) o pedir el conductor 99 (404).",
    lista: { titulo: "Todo lo que mandaste, a escala", texto: "Cada envío arranca en cero, así podés comparar uno con otro. Tocá una petición para ver qué hizo la API con ella." },
    resumen: (conductor, clave) => `conductor ${conductor} · ${clave}`, sinClave: "sin clave", sinMirarClave: "ingenua",
    ruta: "Versión", corregida: "Corregida (/reservas)", ingenua: "Ingenua (/ingenuo/reservas)",
    clave: "Idempotency-Key (vacía para mandarla sin clave)", nueva: "Generar UUID",
    cliente: "Cliente", conductor: "Conductor (1 a 10)", fecha: "Fecha y hora", copias: "Copias a la vez", pausa: "Pausa en ms",
    enviar: "Enviar",
  },
};

const en = {
  otroIdioma: "Español",
  titulo: "Idempotency and concurrency control",
  credito: "Research project demo · Group 2 · Topics 9 and 10 · POST /reservas",
  conexion: { conectando: "Connecting", conectada: "API connected", caida: "The API is not responding" },
  vaciar: "Empty tables",
  sinApi: "The API is not responding. Start it with docker compose up --wait",
  menu: {
    nombre: "Cases",
    reintentos: "Retries", carreras: "Races",
    todos: "Run all six",
    manual: "Try it by hand",
    estado: { ok: "went as expected", bug: "reproduced the bug", falla: "did not go as expected" },
  },
  diapositivas: (ns) => (ns.length > 1 ? `Slides ${enumerar(ns, "and", "to")}` : `Slide ${ns[0]}`),
  esperamos: "What we expect",
  ejecutar: (n) => `Run case ${n}`,
  ejecutando: "Running",
  escena: {
    con: { clave: ["UNIQUE (clave)", "once per key"], conductor: ["FOR UPDATE", "one at a time"] },
    sin: { clave: ["no UNIQUE", "ignores the key"], conductor: ["no FOR UPDATE", "nobody waits"] },
    conductor: (n) => `Driver ${n}`, horario: (dia, mes, hora) => `${MONTHS[mes - 1]} ${Number(dia)} at ${hora}`,
    cuenta: (n) => (n === 1 ? "1 reservation" : `${n} reservations`), espera: (ms) => `waiting ${ms} ms`, copia: "201, copy",
  },
  colores: { creada: "created the reservation", replay: "replay: stored response", rechazada: "rejected (400, 404, 409 or 422)" },
  repeticion: {
    antes: "Each car is a request, and the parking bay is the driver at that time. Run the case to see them go.",
    enVivo: "Too fast to see. The slow-motion replay comes next.",
    salen: "The requests leave.",
    deNuevo: "Watch again", seguir: "Resume", pausar: "Pause", cabezal: "Moment of the run",
    velocidad: (veces) => `${veces} times slower`,
  },
  varios: {
    intento: (ns) => `Attempts ${enumerar(ns, "and", "to")}`, cliente: (ns) => `Clients ${enumerar(ns, "and", "to")}`,
    manual: (ns) => `Requests ${enumerar(ns, "and", "to")}`, original: () => "Both requests", reuso: () => "Both requests",
  },
  momentos: {
    titulo: "Step by step",
    guardaClave: (q, varios) => (varios ? `${q} each store their own key.` : `${q} stores the key.`),
    esperaClave: (q, varios) => (varios ? `${q} find the key in use and wait.` : `${q} finds the key in use and waits.`),
    bloquea: (q) => `${q} locks the driver. Nobody else enters the junction.`,
    esperaConductor: (q, varios) => (varios ? `${q} wait: the driver is locked.` : `${q} waits: the driver is locked.`),
    libreIngenua: (q, varios) => (varios ? `${q} ask if the driver is free, and the answer is always yes.` : `${q} asks if the driver is free. Yes.`),
    crea: (q) => `${q} creates the reservation. The commit lifts the barrier.`,
    creaIngenua: (q) => `${q} creates the reservation.`,
    duplica: (q) => `${q} creates another one, in the same bay.`,
    copia: (q, varios) => (varios ? `${q} take a copy of the stored response.` : `${q} takes a copy of the stored response.`),
    error409: (q, varios) => (varios ? `${q} ask and the driver is taken: 409.` : `${q} asks and the driver is taken: 409.`),
    error422: (q) => `${q}: that key belongs to another request, 422.`,
    error404: (q) => `${q}: that driver does not exist, 404.`,
    rechaza: (q, varios) => (varios ? `${q} go back without a reservation.` : `${q} goes back without a reservation.`),
  },
  ruta: {
    titulo: "The same run, to scale", texto: "How long each request worked and how long it waited. Pick one to see what the API did with it.",
    respondidas: (n, total) => `${n} of ${total} answered`,
  },
  leyenda: { trabajo: "the API is working", espera: "waiting for another request", cola: "queued in the browser" },
  quien: {
    intento: (n) => `Attempt ${n}`, cliente: (n) => `Client ${n}`, original: () => "Original request",
    reuso: () => "Reused key", manual: (n) => `Request ${n}`,
  },
  llegada: {
    enCurso: "in progress", creada: "created the reservation", replay: "stored response", sinRespuesta: "no response",
    ms: (ms) => `${ms} ms`, espero: (ms, total) => `waited ${ms} of ${total} ms`,
  },
  carreras: {
    fila: (ms) => (ms === 0 ? "Naive, together" : `Naive, ${ms} ms apart`), corregida: "Fixed, together",
    dobles: (n, total) => `${n} of ${total} double`,
    explicacion: "Each bay is a race for a different time slot. Two cars in one bay are two reservations for the same driver.",
  },
  casos: {
    1: {
      menu: "Retries in a row",
      titulo: "The client retries ten times",
      texto: "It sends the reservation, gets no answer and tries again, always with the same `Idempotency-Key`. Without that key, each attempt would create another reservation or collide with the one it had just made.",
      esperado: ["Only 1 reservation in the database.", "The 1st request creates the reservation (201).", "The other 9 get the stored response (replay)."],
      cartel: (d) => `${d.reservas} reservation for 10 attempts`,
      relato: (d) => `The first attempt took ${d.primera} ms. The other nine took ${d.reintento} ms on average: the API found the key and returned the stored response without booking again.`,
    },
    2: {
      menu: "Retries at once",
      titulo: "All ten attempts arrive together",
      texto: "A proxy that resends or an impatient client sends the same thing in parallel. Looking for the key before storing it is not enough, because nobody would find it. The API inserts it right away and `UNIQUE (clave)` makes the others wait.",
      esperado: ["Only 1 reservation in the database.", "Only 1 request creates it; the others are replays."],
      cartel: (d) => `${d.reservas} reservation for 10 simultaneous attempts`,
      relato: (d, quien) => `${quien(d.primera)} stored the key. Another ${d.esperaron} waited for its commit, up to ${d.espera} ms, and got the same response.`
        + (d.enCola > 0 ? ` The remaining ${d.enCola} never competed: the browser opens 6 connections at a time, so they left later.` : ""),
    },
    3: {
      menu: "Same key, other request",
      titulo: "The key is reused for another trip",
      texto: "The client sends the key of an existing reservation, but now asks for driver 6 instead of driver 3. If the API returned the stored response, the client would believe it had booked driver 6.",
      esperado: ["The original creates the reservation (201).", "The reuse gets a 422 Unprocessable Content.", "No reservation is created for driver 6."],
      cartel: (d) => `Rejected with ${d.status}`,
      relato: () => "The SHA-256 of the request is stored with the key. The one for driver 6 gives another hash, so the API knows this is not a retry.",
    },
    4: {
      menu: "Naive version",
      titulo: "Two clients ask for the same driver",
      texto: "They go to `/ingenuo/reservas`, which asks if the driver is free and then inserts. It runs in a transaction, but under `READ COMMITTED` both can ask before either one inserts.",
      esperado: ["Both get a 201.", "2 reservations are left for the same driver: the double-booking bug."],
      cartel: (d) => `${d.reservas} reservations for the same driver and time`,
      relato: () => "Neither waited for the other. Both read \"free\", both inserted and both got a 201, so no client finds out.",
    },
    5: {
      menu: "Fixed version",
      titulo: "The same race, with a lock",
      texto: "Now they go to `/reservas`. `SELECT … FOR UPDATE` locks the driver's row and lets one through at a time. Each client has its own key, because these are two different requests.",
      esperado: ["One gets a 201.", "The other gets a 409 Conflict: the driver is taken.", "Only 1 reservation in the database."],
      cartel: (d) => `${d.reservas} reservation and one timely rejection`,
      relato: (d, quien) => `${quien(d.primera)} locked the driver. ${quien(d.rechazada)} waited ${d.espera} ms and, once it could ask, the reservation was already there: 409.`,
    },
    6: {
      menu: "Without the pause",
      titulo: "What if nobody widens the window?",
      texto: "In cases 4 and 5 the API waits 300 ms between asking and inserting, so the race always shows. There is no pause here. Each row is 20 races, and in each row the second request leaves a little later.",
      esperado: ["The naive version double-books when both arrive almost together.", "The fixed one never does: 20 races and 20 reservations."],
      cartel: (d) => `The naive version double-booked in ${d.ingenua} of ${d.total} races`,
      relato: (d) => (d.ingenua > 0
        ? "The fixed one, in none. Without the pause, the bug needs both requests to arrive almost together. That is why a test with a single user does not find it."
        : "No race overlapped in this run. The bug is still there: run it again."),
    },
  },
  falla: { cartel: "This is not the expected result", relato: "Look at the checks, and at the logs with `docker compose logs app`." },
  error: { cartel: "The case could not run", relato: (mensaje) => `${mensaje}. Check that the API is up and try again.` },
  esperado: (valor) => `(expected ${[valor].flat().join(" and ")})`,
  pruebas: {
    reservas: (conductor, n) => `Reservations for driver ${conductor} in the database: ${n}`,
    respuestas: (nuevas, guardadas) => `Responses: ${nuevas} new and ${guardadas} stored`,
    iguales: (si) => (si ? "All ten response bodies are identical" : "The response bodies are different"),
    estados: (estados) => `Responses: ${lista(estados)}`,
    dobles: (n, total) => `Double bookings in the fixed version: ${n} of ${total}`,
  },
  recorrido: {
    titulo: (quien) => `What the API did with: ${quien}`,
    pasos: {
      clave: "Store the key", conductor: "Lock the driver", verificar: "Is the driver free?",
      pausa: "Demo pause", crear: "Create the reservation", guardar: "Store the response",
    },
    tardo: (ms) => `${ms} ms`, espero: (ms) => `waited ${ms} ms`, noLlego: "not reached", noHizoFalta: "not needed",
    final: {
      creada: "Commit: the reservation and the response are saved together.",
      ingenua: "Commit, without knowing if another transaction did the same.",
      replay: "The key was there, with the same request: it returns the stored response.",
      422: "The key was there, with a different request.",
      404: "The driver does not exist. The rollback frees the key.",
      409: "There is already a reservation at that time. The rollback frees the key.",
      vencido: "The wait for the lock timed out. The rollback frees the key.",
      antes: "The API rejected it before opening the transaction.",
      error: "The request failed.",
    },
  },
  mensaje: "Request and response",
  copiar: "Copy as curl", copiado: "Copied",
  base: {
    titulo: "Tables",
    texto: "What was left in PostgreSQL. Each case starts by emptying them.",
    reservas: "`UNIQUE (conductor_id, fecha_hora)`", reservasIngenuas: "No `UNIQUE`", claves: "`UNIQUE (clave)`. The hash is the SHA-256 of the request, its first 10 digits.",
    sinFilas: "No rows", mas: (n) => `and ${n} more`,
    dobles: (n) => (n === 1 ? "1 double booking" : `${n} double bookings`),
  },
  manual: {
    para: "For the questions at the oral exam",
    titulo: "Build your own request",
    texto: "The tables are not emptied here, so each request meets whatever the previous ones left. Try sending the same thing twice (replay), changing the driver but not the key (422), sending no key (400), or asking for driver 99 (404).",
    lista: { titulo: "Everything you sent, to scale", texto: "Each send starts at zero, so you can compare one with another. Pick a request to see what the API did with it." },
    resumen: (conductor, clave) => `driver ${conductor} · ${clave}`, sinClave: "no key", sinMirarClave: "naive",
    ruta: "Version", corregida: "Fixed (/reservas)", ingenua: "Naive (/ingenuo/reservas)",
    clave: "Idempotency-Key (empty to send none)", nueva: "Generate UUID",
    cliente: "Client", conductor: "Driver (1 to 10)", fecha: "Date and time", copias: "Copies at once", pausa: "Pause in ms",
    enviar: "Send",
  },
};

export const TEXTOS = { es, en };
