<div align="center">

<img src="docs/img/logo.svg" alt="Dos autos y un lugar para estacionar" width="120">

# Idempotencia y concurrencia

**Una API de reservas que no repite una reserva ni le da el mismo conductor a dos personas.**

Corre sobre Spring Boot y un PostgreSQL real, y tiene un panel que repite cada petición en cámara lenta:<br>cada auto es una petición, y el lugar para estacionar es el conductor a las 18:00.

<a href="#en-windows"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/es/download-windows-dark.svg"><img src="docs/img/es/download-windows-light.svg" alt="Correr en Windows" height="46"></picture></a>
<a href="#en-linux-y-macos"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/es/download-linux-dark.svg"><img src="docs/img/es/download-linux-light.svg" alt="Correr en Linux" height="46"></picture></a>

<a href="https://github.com/wolkowyski/demo-idempotencia-concurrencia/releases/latest"><img src="https://img.shields.io/github/v/release/wolkowyski/demo-idempotencia-concurrencia?style=flat-square&color=2f81f7&label=versi%C3%B3n" alt="versión"></a>
<a href="https://github.com/wolkowyski/demo-idempotencia-concurrencia/actions/workflows/demo.yml"><img src="https://img.shields.io/github/actions/workflow/status/wolkowyski/demo-idempotencia-concurrencia/demo.yml?branch=main&style=flat-square&label=tests" alt="tests"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/licencia-MIT-6e7681?style=flat-square" alt="licencia: MIT"></a>

<img src="https://img.shields.io/badge/Java%2021-ED8B00?style=flat-square&logo=openjdk&logoColor=white" alt="Java 21">
<img src="https://img.shields.io/badge/Spring%20Boot-6DB33F?style=flat-square&logo=springboot&logoColor=white" alt="Spring Boot">
<img src="https://img.shields.io/badge/PostgreSQL%2016-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 16">
<img src="https://img.shields.io/badge/Flyway-CC0200?style=flat-square&logo=flyway&logoColor=white" alt="Flyway">
<img src="https://img.shields.io/badge/JavaScript-8A6100?style=flat-square&logo=javascript&logoColor=white" alt="JavaScript">
<img src="https://img.shields.io/badge/JUnit%205-25A162?style=flat-square&logo=junit5&logoColor=white" alt="JUnit 5">
<img src="https://img.shields.io/badge/Testcontainers-291A3F?style=flat-square" alt="Testcontainers">
<img src="https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker">
<img src="https://img.shields.io/badge/GitHub%20Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white" alt="GitHub Actions">

[English](README.md) · **Español**

[El problema](#-el-problema) &nbsp;·&nbsp;
[Qué hace](#-qué-hace) &nbsp;·&nbsp;
[Instalación](#-instalación) &nbsp;·&nbsp;
[Los seis casos](#-los-seis-casos) &nbsp;·&nbsp;
[Cómo funciona](#-cómo-funciona) &nbsp;·&nbsp;
[Límites](#-límites) &nbsp;·&nbsp;
[Contexto](#-contexto)

<picture>
  <source media="(max-width: 600px)" srcset="docs/img/es/panel-phone.webp">
  <img src="docs/img/es/panel.webp" alt="Cámara lenta vista desde arriba: sin bloqueos dos autos terminan en el mismo lugar; con un lock el segundo espera en la barrera y se va con un 409" width="100%">
</picture>

<sub>Casos 4 y 5: las mismas dos peticiones, primero sin bloqueos y después con ellos.</sub>

</div>

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/problem-dark.svg"><img src="docs/img/icons/problem-light.svg" alt="" width="26" align="absmiddle"></picture> El problema

Los dos aparecen en una sola operación, `POST /reservas`:

| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/branch-dark.svg"><img src="docs/img/icons/branch-light.svg" alt="" width="36" align="absmiddle"></picture><br>El cliente la manda otra vez | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/activity-dark.svg"><img src="docs/img/icons/activity-light.svg" alt="" width="36" align="absmiddle"></picture><br>Dos personas quieren lo mismo |
|:---:|:---:|
| La respuesta tarda, alguien hace doble clic o un proxy reenvía. El servidor no sabe que es la misma petición, y reserva de nuevo. | Preguntan en el mismo momento, las dos ven libre al conductor y las dos reservan. Ninguna recibe un error, así que nadie se entera. |

El segundo es fácil de pasar por alto: necesita dos peticiones a un milisegundo de distancia, así que los tests pasan, y aparece con usuarios reales. Una transacción tampoco lo evita: la versión con el bug también es `@Transactional`.

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/what-dark.svg"><img src="docs/img/icons/what-light.svg" alt="" width="26" align="absmiddle"></picture> Qué hace

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/img/es/race-phone-dark.svg">
  <source media="(max-width: 600px)" srcset="docs/img/es/race-phone-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/es/race-dark.svg">
  <img src="docs/img/es/race-light.svg" alt="Sin bloqueos los dos clientes ven libre al conductor y los dos reservan. Con el lock, el segundo espera, vuelve a mirar y recibe un 409" width="100%">
</picture>

- **Peticiones repetidas:** el cliente manda un header `Idempotency-Key`, y la API lo guarda con `UNIQUE (clave)`. Un reintento recibe la respuesta que quedó guardada, y la reserva se crea una sola vez.
- **Peticiones al mismo tiempo:** `SELECT … FOR UPDATE` bloquea la fila del conductor. La segunda petición espera, mira cuando la primera terminó y recibe un `409`. `UNIQUE (conductor_id, fecha_hora)` queda de respaldo.

Todo corre en una sola transacción de PostgreSQL. El lock está en la base y no en un `synchronized` de Java, así que también vale con varias copias de la API.

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/install-dark.svg"><img src="docs/img/icons/install-light.svg" alt="" width="26" align="absmiddle"></picture> Instalación

Solo hace falta Docker: Java, Maven y PostgreSQL corren dentro de los contenedores.

### En Windows

Con [Docker Desktop](https://www.docker.com/products/docker-desktop/) abierto, en PowerShell:

```powershell
git clone https://github.com/wolkowyski/demo-idempotencia-concurrencia.git
cd demo-idempotencia-concurrencia
docker compose up --build --wait
start http://localhost:8080
```

### En Linux y macOS

```bash
git clone https://github.com/wolkowyski/demo-idempotencia-concurrencia.git
cd demo-idempotencia-concurrencia
docker compose up --build --wait
bash demo.sh      # los casos 1 a 5 en la terminal
```

Abrí [localhost:8080](http://localhost:8080), elegí un caso y ejecutalo. `docker compose down -v` apaga todo y borra la base. En Windows, `bash demo.sh` anda desde Git Bash.

<details>
<summary><b>Configuración</b></summary>

| Qué controla | Por defecto |
|---|---|
| La conexión a PostgreSQL<br>`DB_URL`, `DB_USER`, `DB_PASSWORD` | la de la demo |
| Pausa entre mirar y reservar, hasta 2000 ms. `?ventanaMs=` la cambia para una petición<br>`VENTANA_CARRERA_MS` | `300` |
| Espera máxima por un lock antes de responder `409`<br>`LOCK_TIMEOUT_MS` | `5000` |
| Cuánto se conservan las claves<br>`IDEMPOTENCIA_TTL_HORAS` | `24` |
| Tiempo entre purgas de claves viejas<br>`IDEMPOTENCIA_PURGA_MS` | `3600000` |

Cada versión publica la API como `ghcr.io/wolkowyski/demo-idempotencia-concurrencia`. Necesita un PostgreSQL y las tres variables `DB_*`.

</details>

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/features-dark.svg"><img src="docs/img/icons/features-light.svg" alt="" width="26" align="absmiddle"></picture> Los seis casos

| Caso | Qué se manda | Resultado |
|---|---|---|
| **1** | 10 peticiones iguales, una tras otra | 1 reserva. Las otras 9 reciben la respuesta guardada |
| **2** | Las mismas 10 a la vez | 1 reserva. Las otras 9 la esperan |
| **3** | Una clave ya usada, con otro conductor | `422`, no se crea nada |
| **4** | Dos clientes, el mismo conductor, sin bloqueos | El bug: dos `201`, el conductor reservado dos veces |
| **5** | Los mismos dos, con el lock | Un `201` y un `409` |
| **6** | 100 carreras sin la pausa que ayuda a verlo | La versión con el bug igual falla; la corregida, nunca |

### ¿Y si llega diez veces a la vez?

<picture>
  <source media="(max-width: 600px)" srcset="docs/img/es/case-2-phone.webp">
  <img src="docs/img/es/case-2.webp" alt="Caso 2: un auto tiene al conductor, cinco esperan en la barrera de la clave y cuatro todavía no salieron" width="100%">
</picture>

Un intento hace el trabajo y los demás esperan su commit en la barrera del `UNIQUE (clave)`. Después cada uno se lleva una copia de la respuesta. Los últimos cuatro siguen en la cola del navegador, que abre seis conexiones a la vez.

### ¿Pasa de verdad, o solo con la pausa?

<picture>
  <source media="(max-width: 600px)" srcset="docs/img/es/case-6-phone.webp">
  <img src="docs/img/es/case-6.webp" alt="Caso 6: cada lugar es una carrera. La versión con el bug tiene dos autos en el mismo lugar cuando las peticiones llegan juntas o a 1 ms; la corregida, nunca" width="100%">
</picture>

Cada lugar es una carrera por un horario distinto, con 0, 1, 2 o 5 ms entre las dos peticiones. Dos autos en el mismo lugar son dos reservas para el mismo conductor. Acá falló siempre que llegaron juntas, y algunas de las veces que estaban a 1 ms: por eso un test puede pasar cien veces y el bug seguir ahí.

### ¿Cómo veo qué pasó?

Una corrida dura unos 300 ms, demasiado rápido para seguirla, así que el panel la repite en cámara lenta. La API mide cada paso y manda los tiempos en el header estándar `Server-Timing`, y esos son los que usa la repetición. Lo único agregado es el viaje entre un punto y otro.

<table><tr><td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/activity-dark.svg"><img src="docs/img/icons/activity-light.svg" alt="" width="22" align="absmiddle"></picture> &nbsp;<b>Cualquier&nbsp;momento</b></td><td>La barra y la lista de pasos mueven la escena.</td></tr><tr><td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/bars-dark.svg"><img src="docs/img/icons/bars-light.svg" alt="" width="22" align="absmiddle"></picture> &nbsp;<b>Línea&nbsp;de&nbsp;tiempo</b></td><td>Cuánto trabajó cada petición y cuánto esperó, a escala.</td></tr><tr><td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/terminal-dark.svg"><img src="docs/img/icons/terminal-light.svg" alt="" width="22" align="absmiddle"></picture> &nbsp;<b>Una&nbsp;petición</b></td><td>Sus pasos con su SQL, el mensaje y la respuesta, lista para copiar como <code>curl</code>.</td></tr><tr><td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/notes-dark.svg"><img src="docs/img/icons/notes-light.svg" alt="" width="22" align="absmiddle"></picture> &nbsp;<b>A&nbsp;mano</b></td><td>Cualquier otra petición, hasta diez copias a la vez. Todo lo que mandás queda en una lista, para comparar.</td></tr></table>

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/how-dark.svg"><img src="docs/img/icons/how-light.svg" alt="" width="26" align="absmiddle"></picture> Cómo funciona

Todo el flujo está en [`ReservaService`](src/main/java/ar/edu/utn/frre/grupo2/demo/reserva/ReservaService.java), en cinco pasos comentados:

```mermaid
sequenceDiagram
    autonumber
    participant C as Cliente
    participant A as API
    participant P as PostgreSQL
    C->>A: POST /reservas + Idempotency-Key
    A->>P: BEGIN, INSERT clave ON CONFLICT DO NOTHING
    alt la clave ya existía
        Note over A,P: si seguía en curso, el INSERT esperó su COMMIT
        A-->>C: 201 con la respuesta guardada, o 422 si cambió el body
    else clave nueva
        A->>P: SELECT conductor FOR UPDATE
        A->>P: ¿hay una reserva en ese horario?
        alt ocupado
            A->>P: ROLLBACK, la clave no queda
            A-->>C: 409 Conflict
        else libre
            A->>P: INSERT reserva, guardar respuesta, COMMIT
            A-->>C: 201 Created
        end
    end
```

<details>
<summary><b>Todas las respuestas</b></summary>

| Status | Cuándo |
|---|---|
| `201` | Reserva creada (`Idempotent-Replayed: false`), o la respuesta guardada de una petición igual (`true`) |
| `400` | Falta la `Idempotency-Key` o tiene un formato inválido, o el body es inválido |
| `404` | El conductor no existe |
| `409` | El conductor está ocupado en ese horario, u otra petición retuvo el lock por más de `LOCK_TIMEOUT_MS` |
| `422` | La clave ya se usó con un body distinto |

Los errores son `application/problem+json` (RFC 9457).

</details>

<details>
<summary><b>Las reglas de la clave</b></summary>

- Es obligatoria, de 8 a 255 caracteres, con letras, números y `- _ . :`. Un UUID sirve. Se aceptan las comillas alrededor, como en el draft de la IETF.
- Solo se guardan las respuestas exitosas. Después de un `409` o un `404` la clave queda libre, así que el cliente puede reintentar con ella.
- Un proceso borra cada hora las claves con más de 24 horas. Después de eso, la misma clave cuenta como nueva.

</details>

<details>
<summary><b>Las tablas</b></summary>

```mermaid
erDiagram
    conductores ||--o{ reservas : "UNIQUE (conductor_id, fecha_hora)"
    conductores ||--o{ reservas_ingenuas : "sin UNIQUE"
    conductores {
        bigint id PK
        varchar nombre
    }
    reservas {
        bigserial id PK
        bigint cliente_id
        bigint conductor_id FK
        timestamp fecha_hora
        timestamptz creada_en
    }
    reservas_ingenuas {
        bigserial id PK
        bigint cliente_id
        bigint conductor_id FK
        timestamp fecha_hora
        timestamptz creada_en
    }
    idempotency_records {
        bigserial id PK
        varchar clave UK
        char hash "SHA-256 del body"
        varchar estado "EN_CURSO o COMPLETADA"
        integer status_http
        text respuesta
        timestamptz creado_en
    }
```

</details>

<details>
<summary><b>Cómo está organizado el código</b></summary>

```text
src/main/java/…/demo/
  reserva/       el controller y las dos versiones del servicio, corregida e ingenua
  soporte/       errores, tiempos de cada paso, purga de claves y endpoints del panel
src/main/resources/
  db/migration/  tablas, restricciones UNIQUE y conductores de ejemplo
  static/        el panel, un archivo por parte de la pantalla
explicacion/     guía de estudio y scripts sueltos
demo.sh          casos 1 a 5 desde la terminal
```

El panel es HTML, CSS y JavaScript sin bibliotecas. `api.js` manda y mide, `guion.js` convierte los tiempos en un guion, `escena.js` lo dibuja y `panel.js` junta las partes.

</details>

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/limits-dark.svg"><img src="docs/img/icons/limits-light.svg" alt="" width="26" align="absmiddle"></picture> Límites

- **La ventana de la carrera es más ancha a propósito.** Una pausa de 300 ms hace que el caso 4 falle siempre. La versión corregida tiene la misma pausa, dentro del lock. El caso 6 la saca.
- **Los que esperan retienen una conexión.** Las reservas de un conductor corren de a una, así que una cola bastante larga termina en `409`.
- **Los horarios son exactos.** 18:00 y 18:01 son lugares distintos: no hay duración del viaje ni zona horaria.
- **Es una demo, no un servicio.** No hay inicio de sesión, así que las claves no son de un cliente, y `POST /demo/reset` vacía las tablas. Los puertos se abren solo para tu computadora.

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/dev-dark.svg"><img src="docs/img/icons/dev-light.svg" alt="" width="26" align="absmiddle"></picture> Contribuir

```bash
./mvnw verify     # levanta la API y un PostgreSQL; necesita Java 21 y Docker
bash demo.sh      # contra la demo levantada, con curl y psql
```

Los [tests](src/test/java/ar/edu/utn/frre/grupo2/demo/ReservationFlowTest.java) sueltan sus hilos en el mismo instante y verifican cada caso dos veces: por HTTP y con una consulta a la base. En Windows, `mvnw.cmd verify`. GitHub Actions corre los dos y los scripts de la teoría con cada cambio.

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/report-dark.svg"><img src="docs/img/icons/report-light.svg" alt="" width="26" align="absmiddle"></picture> Contexto

Trabajo de investigación del **Grupo 2** para *Desarrollo de Software*, Ingeniería en Sistemas de Información, UTN Facultad Regional Resistencia, 2026. Los temas fueron idempotencia y deduplicación (9), y condiciones de carrera y control de concurrencia (10). Este repositorio lo escribió [Braian Wolkowyski](https://github.com/wolkowyski), integrante del grupo.

- [`explicacion/`](explicacion/README.md) tiene diez ejemplos chicos de la teoría en Python, la misma demo en un solo archivo de Java o de Python y una guía de dónde está cada concepto.
- [tp-investigacion-grupo2-ds](https://github.com/wolkowyski/tp-investigacion-grupo2-ds) muestra los mismos temas paso a paso en la terminal, con SQLite y bloqueo optimista.
- [FRRe-DS/2026-02-TPI](https://github.com/FRRe-DS/2026-02-TPI) los aplica en el trabajo integrador de la materia.

Fuentes: [IETF draft *Idempotency-Key*](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/), [RFC 9110 §9.2.2](https://www.rfc-editor.org/rfc/rfc9110#section-9.2.2), [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457), [Stripe](https://docs.stripe.com/api/idempotent_requests), PostgreSQL 16: [aislamiento](https://www.postgresql.org/docs/16/transaction-iso.html), [bloqueos](https://www.postgresql.org/docs/16/explicit-locking.html).

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/license-dark.svg"><img src="docs/img/icons/license-light.svg" alt="" width="26" align="absmiddle"></picture> Licencia

[MIT](LICENSE) © 2026 Grupo 2, Desarrollo de Software, UTN FRRe

La tipografía del panel, Overpass, tiene la [SIL Open Font License](src/main/resources/static/fonts/OFL.txt).

<sub>Las imágenes se grabaron con la API corriendo.</sub>
