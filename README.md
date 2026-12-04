# Idempotencia y control de concurrencia

[![Demo](https://github.com/wolkowyski/demo-idempotencia-concurrencia/actions/workflows/demo.yml/badge.svg)](https://github.com/wolkowyski/demo-idempotencia-concurrencia/actions/workflows/demo.yml)
[![Java](https://img.shields.io/badge/Java-21-ED8B00?logo=openjdk&logoColor=white)](https://openjdk.org/)
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.5-6DB33F?logo=springboot&logoColor=white)](https://spring.io/projects/spring-boot)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Testcontainers](https://img.shields.io/badge/tests-Testcontainers-2496ED?logo=docker&logoColor=white)](https://testcontainers.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Una API de reservas que no duplica cuando el cliente reintenta y no asigna dos veces el mismo conductor cuando dos pedidos llegan juntos.** Lo resuelve con el header `Idempotency-Key` (draft IETF), `SELECT … FOR UPDATE` y restricciones `UNIQUE`, y lo prueba contra un PostgreSQL real.

![Panel de la demo: la versión ingenua asigna dos veces al conductor; la corregida responde 201 y 409](docs/img/demo-panel.gif)

## Qué demuestra

Una sola operación, `POST /reservas`, con dos problemas clásicos de backend:

| Problema | Qué pasa sin control | Cómo lo resuelve |
|---|---|---|
| **Reintentos** (timeout, doble clic, balanceador que reenvía) | La misma reserva se crea varias veces | La clave se guarda en `idempotency_records` con `UNIQUE (clave)`. Un reintento recibe la respuesta guardada (*replay*); si cambió el body, `422` |
| **Condición de carrera** (check-then-act) | Dos clientes ven al conductor libre y los dos reservan | `SELECT … FOR UPDATE` bloquea la fila del conductor, y `UNIQUE (conductor_id, fecha_hora)` queda como red de seguridad: uno recibe `201` y el otro `409` |

Todo ocurre en **una sola transacción** de PostgreSQL. La exclusión vive en la base y no en un `synchronized`, así que funciona igual con varias réplicas de la API.

## Probalo en 1 minuto

Solo hace falta Docker. Java y Maven se usan dentro de los contenedores.

```bash
git clone https://github.com/wolkowyski/demo-idempotencia-concurrencia.git
cd demo-idempotencia-concurrencia
docker compose up --build -d      # PostgreSQL + API (la primera vez compila, tarda unos minutos)
```

Abrí **http://localhost:8080**: cada pestaña es un caso con su botón **Ejecutar**. Para correr los cinco casos por consola: `bash demo.sh`. Para apagar y borrar la base: `docker compose down -v`.

## Los cinco casos

| Caso | Endpoint | Qué se hace | Resultado |
|---|---|---|---|
| 1 | `POST /reservas` | 10 peticiones idénticas, una tras otra, misma clave | 1 reserva; los reintentos devuelven el mismo `201` con `Idempotent-Replayed: true` |
| 2 | `POST /reservas` | 10 peticiones idénticas **en paralelo**, misma clave | 1 reserva; las otras 9 esperan el COMMIT y hacen replay |
| 3 | `POST /reservas` | Misma clave, body distinto | `422 Unprocessable Content`, sin reserva nueva |
| 4 | `POST /ingenuo/reservas` | 2 clientes, mismo conductor y horario, en paralelo | **Bug reproducido:** 2 reservas (doble asignación) |
| 5 | `POST /reservas` | La misma carrera, en la versión corregida | 1 `201` + 1 `409 Conflict`, 1 reserva |

| Caso 4 · versión ingenua (bug) | Caso 5 · versión corregida |
|---|---|
| ![Dos reservas para el mismo conductor](docs/img/panel-caso4-ingenua.png) | ![Una reserva y un 409](docs/img/panel-caso5-corregida.png) |

<details>
<summary>Caso 2: diez reintentos en paralelo, una sola reserva</summary>

![Diez barras: una crea la reserva y nueve hacen replay](docs/img/panel-caso2.png)

Las barras terminan casi juntas: las otras nueve esperaron en el `UNIQUE (clave)` hasta el COMMIT de la primera y después leyeron la respuesta guardada.
</details>

## Cómo funciona

```mermaid
sequenceDiagram
    autonumber
    participant C as Cliente
    participant A as API (ReservaService)
    participant P as PostgreSQL
    C->>A: POST /reservas + Idempotency-Key
    A->>P: BEGIN · INSERT clave ON CONFLICT DO NOTHING
    alt la clave ya existía
        P-->>A: 0 filas (si estaba en curso, esperó su COMMIT)
        A-->>C: 201 con la respuesta guardada (replay) · 422 si cambió el body
    else clave nueva
        A->>P: SELECT conductor FOR UPDATE
        A->>P: ¿ya hay reserva en ese horario?
        alt ocupado
            A-->>C: 409 Conflict (ROLLBACK, la clave no queda)
        else libre
            A->>P: INSERT reserva · guardar respuesta · COMMIT
            A-->>C: 201 Created
        end
    end
```

La misma transacción en SQL (el `lock_timeout` se fija para cada conexión en `application.yml`):

```sql
BEGIN;
  -- Tema 9: registrar la clave. Si otra transacción ya la insertó y no confirmó,
  -- esta sentencia ESPERA en el índice UNIQUE hasta su COMMIT.
  INSERT INTO idempotency_records (clave, hash, estado)
  VALUES (:clave, :sha256_del_body, 'EN_CURSO')
  ON CONFLICT (clave) DO NOTHING;
  -- 0 filas → leer el registro: otro hash → 422 · COMPLETADA → replay

  -- Tema 10: bloqueo pesimista del conductor
  SELECT id FROM conductores WHERE id = :conductor FOR UPDATE;

  -- check-then-act seguro: nadie más puede estar en este punto
  SELECT EXISTS (SELECT 1 FROM reservas WHERE conductor_id = :c AND fecha_hora = :f);  -- → 409
  INSERT INTO reservas (...) VALUES (...);  -- UNIQUE (conductor_id, fecha_hora) como red de seguridad

  -- Respuesta guardada para los replays, en el mismo COMMIT
  UPDATE idempotency_records SET estado = 'COMPLETADA', status_http = 201, respuesta = :json
  WHERE clave = :clave;
COMMIT;
```

Si algo falla, el ROLLBACK borra también la clave, y un reintento vuelve a procesar desde cero.

### Respuestas de `POST /reservas`

| Status | Cuándo |
|---|---|
| `201 Created` | Reserva creada. `Idempotent-Replayed: false` |
| `201 Created` (replay) | Misma clave y mismo body que una petición ya completada. Devuelve el body original con `Idempotent-Replayed: true` |
| `400 Bad Request` | Falta `Idempotency-Key`, la clave tiene un formato inválido o el body está incompleto |
| `404 Not Found` | El conductor no existe |
| `409 Conflict` | El conductor ya tiene una reserva en ese horario, o la petición original con la misma clave sigue en curso y se superó `lock_timeout` |
| `422 Unprocessable Content` | La clave ya se usó con un body distinto |

Los errores se devuelven como `application/problem+json` (RFC 9457).

### Política de idempotencia

- **Clave:** obligatoria en `POST /reservas`. Entre 8 y 255 caracteres (letras, números, `- _ . :`); se recomienda un UUID v4. Se acepta con comillas (formato del draft) o sin ellas.
- **Unicidad:** la clave es única en todo el sistema. Reusarla con otro body devuelve `422`.
- **Expiración:** las claves se borran después de **24 horas**. Pasado ese tiempo, la misma clave se trata como nueva.
- **Qué se guarda:** solo las respuestas exitosas (`201`). Si la operación falla (409, 404), la clave no queda registrada y el cliente puede reintentar.

## Pruebas

Hay dos baterías, y las dos corren en GitHub Actions en cada push ([`.github/workflows/demo.yml`](.github/workflows/demo.yml)):

| Batería | Qué prueba | Cómo se corre |
|---|---|---|
| **JUnit + Testcontainers** ([`ReservationFlowTest`](src/test/java/ar/edu/utn/frre/grupo2/demo/ReservationFlowTest.java)) | Los cinco casos, más el `400` sin clave y el `404` de un conductor inexistente: 7 tests. Levanta la API completa y un PostgreSQL 16 real en un contenedor. Cada caso se verifica por HTTP y con una consulta directa a la base | `./mvnw verify` (necesita Java 21 y Docker) |
| **`demo.sh`** | Los mismos cinco casos contra la API levantada con Compose: 9 verificaciones con `curl` y `psql`. Termina con código `0` si pasan todas | `bash demo.sh` (o `API=http://localhost:8081 bash demo.sh`) |

Las carreras se reproducen de verdad: los tests liberan los hilos en el mismo instante con un `CountDownLatch`, y la versión ingenua tiene una pausa de 300 ms entre el *check* y el *act* para que la doble asignación aparezca siempre (ver [aclaraciones](#aclaraciones-para-la-defensa)).

<details>
<summary>Salida esperada de <code>demo.sh</code></summary>

```
━━ Caso 1 · Reintento secuencial: 10 peticiones idénticas, misma clave ━━
  #1  → 201
  #2  → 201 (replay)
  ...
  ✔ reservas creadas para el conductor 1: 1
  ✔ body del reintento #10 frente al #1: idéntico

━━ Caso 2 · Reintento paralelo: 10 peticiones idénticas al mismo tiempo ━━
  #1  → 201 (replay)
  #5  → 201            ← la única que creó la reserva (el número cambia en cada corrida)
  ...
  ✔ respuestas 201 que crearon algo: 1
  ✔ reservas creadas para el conductor 2: 1

━━ Caso 3 · Reuso de la clave con un body distinto ━━
  Original  conductorId=3 → 201
  Reuso     conductorId=6 → 422  "Idempotency-Key is already used"

━━ Caso 4 · Versión ingenua: 2 clientes reservan el mismo conductor a la vez ━━
  Cliente 101 → 201
  Cliente 102 → 201
  ✔ reservas del conductor 4 (bug de doble asignación reproducido): 2

━━ Caso 5 · Versión corregida: la misma carrera con FOR UPDATE + UNIQUE ━━
  Cliente 101 → 409  "Conductor ocupado"
  Cliente 102 → 201
  ✔ respuestas: 201 409
  ✔ reservas creadas para el conductor 5: 1

━━ Resumen ━━
  9 verificaciones OK, 0 fallas
```
</details>

## Panel visual

El panel en `http://localhost:8080` es la forma recomendada de mostrar la demo:

- **Una pestaña por caso**, con el escenario, qué se espera, cómo lo resuelve el código y un botón **Ejecutar**.
- **Peticiones:** una línea de tiempo con una barra por petición (cuándo salió, cuánto tardó en el servidor y qué respondió).
- **Detalle:** headers y body de lo que se mandó y de lo que respondió la API, incluido el `problem+json`.
- **Base de datos en vivo:** las tablas `reservas`, `reservas_ingenuas` e `idempotency_records`. La doble asignación del caso 4 aparece resaltada.
- **Verificación:** al terminar cada caso consulta la base y marca OK, FALLA o BUG.
- **Petición manual:** para armar una petición a mano, repetirla, cambiarle el body o quitarle la clave.

Las peticiones las hace el navegador, que abre como máximo 6 conexiones a la vez: en el caso 2 las peticiones 7 a 10 esperan en su cola, y el panel lo muestra como un tramo punteado (`demo.sh` manda las 10 juntas). El panel es un único archivo sin dependencias externas, [`index.html`](src/main/resources/static/index.html), y usa dos endpoints de apoyo que no son parte de la API: `GET /demo/estado` y `POST /demo/reset`.

<details>
<summary>Probarla a mano con <code>curl</code></summary>

```bash
# Crear una reserva
curl -i -X POST http://localhost:8080/reservas \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: "8e03978e-40d5-43e8-bc93-6894a57f9324"' \
  -d '{"clienteId": 42, "conductorId": 7, "fechaHora": "2026-11-12T18:00:00"}'

# Repetir exactamente lo mismo → mismo 201, con Idempotent-Replayed: true
# Cambiar conductorId con la misma clave → 422
# Sin el header Idempotency-Key → 400

# Ver la tabla de claves
docker compose exec db psql -U demo -d demo \
  -c "SELECT clave, estado, status_http, creado_en FROM idempotency_records;"
```

- **API:** `http://localhost:8080`
- **PostgreSQL:** `localhost:5433`, con usuario, contraseña y base `demo` (5433 para no chocar con otro PostgreSQL local).
- **Logs en vivo:** `docker compose logs -f app`
</details>

## Estructura

```
src/main/java/ar/edu/utn/frre/grupo2/demo/
├── reserva/            ← lo que se explica
│   ├── ReservaController.java      endpoints e Idempotency-Key obligatoria
│   ├── ReservaService.java         versión corregida: 5 pasos en una transacción
│   └── ReservaIngenuaService.java  versión ingenua: check-then-act sin protección
└── soporte/            ← infraestructura: errores problem+json, purga de claves y panel
src/main/resources/db/migration/V1__esquema.sql   tablas y las dos restricciones UNIQUE
src/test/java/.../ReservationFlowTest.java       los cinco casos con Testcontainers
explicacion/            ← material para explicar la teoría (ver abajo)
```

### Configuración

Variables de entorno en `compose.yaml`:

| Variable | Default | Qué controla |
|---|---|---|
| `VENTANA_CARRERA_MS` | `300` | Pausa entre el *check* y el *act* |
| `LOCK_TIMEOUT_MS` | `5000` | Espera máxima por un lock antes de responder 409 |
| `IDEMPOTENCIA_TTL_HORAS` | `24` | Tiempo de vida de las claves |

### Imagen Docker

Cada versión publicada (tag `v*`) genera la imagen de la API en GitHub Container Registry ([`imagen.yml`](.github/workflows/imagen.yml)):

```bash
docker pull ghcr.io/wolkowyski/demo-idempotencia-concurrencia:latest
```

Necesita un PostgreSQL y las variables `DB_URL`, `DB_USER` y `DB_PASSWORD`. Lo más simple es usar `compose.yaml`, que ya trae las dos piezas.

## Contexto académico

Trabajo de Investigación del **Grupo 2** para **Desarrollo de Software**, Ingeniería en Sistemas de Información, UTN Facultad Regional Resistencia (2026):

- **Tema 9:** idempotencia y deduplicación
- **Tema 10:** condiciones de carrera y control de concurrencia

**Autor de este repositorio:** Braian Wolkowyski ([@wolkowyski](https://github.com/wolkowyski)), integrante del Grupo 2.

La aplicación de estos conceptos en el sistema real de la cátedra está en el TPI, módulo M3: [`FRRe-DS/2026-02-TPI`](https://github.com/FRRe-DS/2026-02-TPI), clase `RegisterDriverLicenseService` (bloqueo pesimista del conductor, tabla `idempotency_records` y ETag/If-Match).

> **Repositorio hermano:** [tp-investigacion-grupo2-ds](https://github.com/wolkowyski/tp-investigacion-grupo2-ds) explica los mismos temas por terminal, paso a paso, en Python y con SQLite.

### Material para explicar la teoría

| Nivel | Para qué | Dónde | Cómo se corre |
|---|---|---|---|
| **10 casos básicos** | La teoría, en Python puro y sin base de datos: 5 casos de idempotencia y 5 de concurrencia, una función corta cada uno | `explicacion/casos_basicos.py` | `docker compose run --rm casos` (o `casos 6` para uno solo) |
| **Demo simple** | El código integrado: los dos temas juntos sobre PostgreSQL, en un solo archivo y sin frameworks. Cada cliente es un hilo | `explicacion/DemoSimple.java` o `demo_simple.py` | `docker compose run --rm simple` o `simple-py` |
| **Demo completa** | El funcionamiento con la API real y el panel | `src/` | `docker compose up --build -d` |

La demo simple usa la base `postgres` del mismo servidor, así que no interfiere con la completa. La primera vez baja el driver de PostgreSQL y necesita la base levantada (`docker compose up -d`).

<details>
<summary>Los 10 casos básicos</summary>

| Caso | Tema | Qué muestra |
|---|---|---|
| 1 | 9 | `fijar(100)` repetido da 100; `sumar(100)` repetido da 300: idempotente frente a no idempotente |
| 2 | 9 | DELETE dos veces: la respuesta cambia (200 y 404) pero el efecto es el mismo |
| 3 | 9 | Deduplicación por clave natural: el mismo usuario dos veces, una sola alta |
| 4 | 9 | Idempotency-Key: 3 reintentos de un pago cobran 3 veces sin clave y 1 vez con clave (replay) |
| 5 | 9 | Misma clave con otro monto: la huella (hash) lo detecta y responde 422 |
| 6 | 10 | Condición de carrera check-then-act: 2 clientes, mismo conductor, 2 reservas (bug) |
| 7 | 10 | Actualización perdida: depósitos de 10 y 20 sobre 100 no dan 130 (bug) |
| 8 | 10 | Solución pesimista: un lock alrededor del check-then-act, 1 reserva y un 409 |
| 9 | 10 | Solución optimista: versión + reintento ante conflicto, saldo final 130 |
| 10 | 9 + 10 | Punto de unión: dos reintentos simultáneos con la misma clave cobran dos veces si no hay control de concurrencia |

Los locks de los casos 8 a 10 viven en la memoria de un solo proceso. Con varias réplicas, el lock tiene que estar en la base de datos: eso es lo que muestran la demo simple y la completa.
</details>

<details>
<summary>Guía para la exposición: código por caso y dónde está cada concepto</summary>

**Orden sugerido para abrir el código:** `V1__esquema.sql` → `ReservaController.java` → `ReservaService.java` → `ReservaIngenuaService.java`. En VS Code, Ctrl + P y el nombre del archivo lo abre directo.

| Caso | Qué pasa en el código |
|---|---|
| 1 · Reintento secuencial | La 1ª petición recorre los pasos 1 a 5 de `ReservaService`. Desde la 2ª, el `INSERT … ON CONFLICT` del paso 1 devuelve 0 filas: el hash coincide, así que vuelve `Resultado.replay(...)` con la respuesta guardada en el paso 5. |
| 2 · Reintento paralelo | Las 10 llegan juntas al paso 1. Una inserta la clave; las otras 9 **esperan en el `UNIQUE (clave)`** hasta que la primera hace COMMIT, después ven 0 filas y hacen replay. |
| 3 · Reuso de clave | Paso 1: la clave existe, pero `hash.equals(...)` da falso porque cambió el conductor: `ProblemaHttp.claveReusada()` responde 422. |
| 4 · Versión ingenua | `ReservaIngenuaService`: los dos clientes hacen el `SELECT EXISTS` (check), los dos ven "libre", los dos esperan la pausa y los dos hacen el `INSERT` (act). No hay `UNIQUE` que los frene. |
| 5 · Versión corregida | Paso 2: el `SELECT … FOR UPDATE` deja pasar a uno solo. El segundo espera el lock y, cuando entra, el paso 3 ya ve la reserva del primero: `ProblemaHttp.conductorOcupado()` responde 409. |

| Concepto (presentación) | Dónde está |
|---|---|
| Header `Idempotency-Key` obligatorio | `reserva/ReservaController.java` |
| Fingerprint: SHA-256 del body | `ReservaRequest.huella()` |
| Tabla de claves, `UNIQUE (clave)` | `db/migration/V1__esquema.sql` y paso 1 de `ReservaService` |
| Bloqueo pesimista `SELECT … FOR UPDATE` | Paso 2 de `ReservaService` |
| `UNIQUE (conductor_id, fecha_hora)` | `db/migration/V1__esquema.sql` |
| Versión ingenua (check-then-act) | `reserva/ReservaIngenuaService.java` |
| TTL de las claves (24 h) | `soporte/PurgaIdempotencia.java` |
| Respuestas `problem+json` (400 / 404 / 409 / 422) | `soporte/ProblemaHttp.java`, `soporte/ManejadorErrores.java` |
| `lock_timeout` | `application.yml` (`connection-init-sql`) |
| Panel visual | `resources/static/index.html`, `soporte/PanelController.java` |
</details>

### Aclaraciones para la defensa

- **La ventana de carrera está agrandada a propósito.** En un sistema real, entre el *check* y el *act* pasan microsegundos, así que la doble asignación aparece de vez en cuando y no a demanda. La pausa de 300 ms hace que el caso 4 se reproduzca siempre. La versión corregida tiene **la misma pausa** y aun así no falla, porque la pausa ocurre con el lock tomado.
- **La versión ingenua también es `@Transactional`.** Eso muestra que una transacción en `READ COMMITTED` (el nivel por defecto de PostgreSQL) no alcanza para evitar el check-then-act.
- **Por qué la exclusión vive en PostgreSQL y no en un `synchronized`.** Con dos o más réplicas de la API, cada JVM tiene su propio monitor. El lock de la base es el único que todas comparten.
- **Simplificaciones respecto de un sistema productivo:** no hay autenticación, así que la clave no se combina con la identidad del cliente, como sugiere la sección 5 del draft. Tampoco se guardan las respuestas de error.

## Fuentes

- RFC 9110, *HTTP Semantics*, §9.2.2 (métodos idempotentes)
- RFC 9457, *Problem Details for HTTP APIs*
- IETF, *draft-ietf-httpapi-idempotency-key-header*
- Stripe API, *Idempotent requests*
- PostgreSQL 16, cap. 13.2 (aislamiento) y 13.3 (bloqueo explícito)

## Licencia

[MIT](LICENSE).

---

Parte del portafolio de [Braian Wolkowyski](https://github.com/wolkowyski).
