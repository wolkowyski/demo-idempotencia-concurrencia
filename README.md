# Idempotency and concurrency control

**English** · [Español](README.es.md)

[![CI](https://github.com/wolkowyski/demo-idempotencia-concurrencia/actions/workflows/demo.yml/badge.svg)](https://github.com/wolkowyski/demo-idempotencia-concurrencia/actions/workflows/demo.yml)
[![Release](https://img.shields.io/github/v/release/wolkowyski/demo-idempotencia-concurrencia)](https://github.com/wolkowyski/demo-idempotencia-concurrencia/releases/latest)
[![Java](https://img.shields.io/badge/Java-21-ED8B00?logo=openjdk&logoColor=white)](https://openjdk.org/)
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.2-6DB33F?logo=springboot&logoColor=white)](https://spring.io/projects/spring-boot)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A booking API that does not duplicate a reservation when the client retries, and does not give the same driver to two clients who ask at the same moment. It uses the `Idempotency-Key` header, `SELECT … FOR UPDATE` and `UNIQUE` constraints on a real PostgreSQL.

![Slow-motion replay seen from above: without locks two cars end up in the same bay; with a lock the second car waits at the barrier and leaves with a 409](docs/img/panel-en.webp)

*Cases 4, 5 and 6 in the panel, recorded from the running API. Each car is a request, and the parking bay is the driver at 18:00.*

## The two problems

Both happen in a single operation, `POST /reservas` (*create a reservation*):

| Problem | Without control | How it is solved |
|---|---|---|
| Retries after a timeout, a double click or a proxy that resends | The same reservation is created several times | The key is stored under `UNIQUE (clave)`. A retry gets the stored response back; the same key with a different body gets a `422` |
| Race condition (check-then-act) | Two clients see the driver free and both book | `SELECT … FOR UPDATE` locks the driver's row, and `UNIQUE (conductor_id, fecha_hora)` backs it up. One client gets `201`, the other `409` |

Everything runs in one PostgreSQL transaction. Because the lock is in the database and not in a Java `synchronized` block, it also holds with several copies of the API running.

## Try it

You only need Docker. Java and Maven run inside the containers.

```bash
git clone https://github.com/wolkowyski/demo-idempotencia-concurrencia.git
cd demo-idempotencia-concurrencia
docker compose up --build --wait
```

Open **http://localhost:8080**, pick a case and run it. `bash demo.sh` runs cases 1 to 5 in the terminal, and `docker compose down -v` stops everything and deletes the database.

## The six cases

| Case | What is sent | Result |
|---|---|---|
| 1. Sequential retries | 10 identical requests, one after another, same key | 1 reservation. The other 9 get the same `201` with `Idempotent-Replayed: true` |
| 2. Parallel retries | The same 10 requests at once | 1 reservation. The other 9 wait for the first commit and then get its response |
| 3. Reused key | Same key, different driver | `422`, nothing created |
| 4. Naive version | 2 clients, same driver and time, on `POST /ingenuo/reservas` | The bug: both get `201` and the driver is booked twice |
| 5. Fixed version | The same race on `POST /reservas` | One `201` and one `409`, 1 reservation |
| 6. Without the pause | 100 races with no artificial pause, 0 to 5 ms between the two requests | The naive version double-books when they arrive about 1 ms apart or less; the fixed one never does |

The naive version is also `@Transactional`. A transaction in `READ COMMITTED`, PostgreSQL's default level, does not prevent the race.

## The panel

![Case 2 from above: one car holds the driver, five wait at the UNIQUE barrier and four have not left yet](docs/img/case-2-en.png)

*Case 2. One attempt does the work, five wait at the `UNIQUE (clave)` barrier for its commit, and four are still queued in the browser, which opens six connections at a time. `demo.sh` sends all ten together.*

A run takes about 300 ms, too fast to follow, so the panel replays it in slow motion. The API measures each step and sends the times in the standard `Server-Timing` header, and those are the times the replay uses. Only the driving between two points is added.

- The slider and the step list move the scene to any moment.
- The timeline shows the same run to scale: how long each request worked and how long it waited.
- Selecting a request shows the steps it went through, with their SQL, the message and the response.
- "Try it by hand" builds any other request and sends up to ten copies at once.

It is in English and Spanish, works with the keyboard and on a phone, and is plain HTML, CSS and JavaScript with no dependencies.

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant A as API
    participant P as PostgreSQL
    C->>A: POST /reservas + Idempotency-Key
    A->>P: BEGIN, INSERT key ON CONFLICT DO NOTHING
    alt the key already existed
        Note over A,P: if it was still in progress, the INSERT waited for its COMMIT
        A-->>C: 201 with the stored response, or 422 if the body changed
    else new key
        A->>P: SELECT driver FOR UPDATE
        A->>P: is there a reservation at that time?
        alt taken
            A->>P: ROLLBACK, the key is not kept
            A-->>C: 409 Conflict
        else free
            A->>P: INSERT reservation, store response, COMMIT
            A-->>C: 201 Created
        end
    end
```

The whole flow is in [`ReservaService`](src/main/java/ar/edu/utn/frre/grupo2/demo/reserva/ReservaService.java), in five commented steps.

### Responses

| Status | When |
|---|---|
| `201` | Reservation created (`Idempotent-Replayed: false`), or the stored response of an earlier identical request (`true`) |
| `400` | `Idempotency-Key` missing or malformed, or an invalid body |
| `404` | The driver does not exist |
| `409` | The driver is taken at that time, or another request held the lock for longer than `LOCK_TIMEOUT_MS` |
| `422` | The key was already used with a different body |

Errors are `application/problem+json` (RFC 9457).

### Idempotency policy

- The key is required, 8 to 255 characters long, and made of letters, digits and `- _ . :`. A UUID works. Quotes around it, as in the IETF draft, are accepted.
- Only successful responses are stored. After a `409` or a `404` the key is free again, so the client can retry with it.
- An hourly job deletes keys older than 24 hours. After that, the same key counts as new.

## Tests

```bash
./mvnw verify    # 22 tests; needs Java 21 and Docker
bash demo.sh     # 9 checks against the running demo, with curl and psql
```

The [JUnit tests](src/test/java/ar/edu/utn/frre/grupo2/demo/ReservationFlowTest.java) start the whole API and a PostgreSQL container with Testcontainers. The race tests release their threads at the same instant, and each case is checked through HTTP and with a query to the database. GitHub Actions runs both suites and the teaching scripts on every pull request.

## Configuration

| Variable | Default | What it controls |
|---|---|---|
| `DB_URL`, `DB_USER`, `DB_PASSWORD` | local demo database | PostgreSQL connection |
| `VENTANA_CARRERA_MS` | `300` | Pause between the check and the insert, up to 2000. `?ventanaMs=` changes it for one request |
| `LOCK_TIMEOUT_MS` | `5000` | Longest wait for a lock before answering `409` |
| `IDEMPOTENCIA_TTL_HORAS` | `24` | How long keys are kept |
| `IDEMPOTENCIA_PURGA_MS` | `3600000` | Time between purges |

Each release publishes the API as `ghcr.io/wolkowyski/demo-idempotencia-concurrencia`. The image needs a PostgreSQL and the three `DB_*` variables; `compose.yaml` already has both parts.

## Project structure

```
src/main/java/…/demo/
├── reserva/      controller and the two versions of the service, fixed and naive
└── soporte/      problem+json errors, step times, key purge and the panel's endpoints
src/main/resources/
├── db/migration/ tables, UNIQUE constraints and sample drivers
└── static/       the panel: cases, texts in both languages, scene and styles
explicacion/      teaching material: study guide and standalone scripts
demo.sh           cases 1 to 5 from the terminal
```

[`explicacion/`](explicacion/README.md) (in Spanish) has ten small Python examples of the theory, the same demo in a single Java or Python file, and a guide to where each concept is in the code.

## Decisions and limits

- **The race window is wider on purpose.** The 300 ms pause makes case 4 fail every time, and the fixed version has the same pause, inside the lock. Case 6 removes it: on the machine used for these recordings the window was about 1 ms, so the bug depends on how close together the requests arrive.
- **Waiting requests hold a connection.** Bookings for one driver run one at a time, so a long enough queue ends in `409` when `LOCK_TIMEOUT_MS` runs out.
- **Slots are exact times.** 18:00 and 18:01 are different slots, with no notion of trip length, and `fechaHora` has no time zone.
- **It is a demo, not a service.** There is no authentication, so keys are not tied to a client as section 5 of the draft suggests, and `POST /demo/reset` empties the tables. Compose publishes the ports on localhost only.

## Context

Research project by Group 2 for *Desarrollo de Software* (Software Development), Information Systems Engineering, UTN Facultad Regional Resistencia, 2026. The topics were idempotency and deduplication (9), and race conditions and concurrency control (10).

This repository was written by [Braian Wolkowyski](https://github.com/wolkowyski), member of Group 2.

- [tp-investigacion-grupo2-ds](https://github.com/wolkowyski/tp-investigacion-grupo2-ds) is its sister project: the same topics step by step in the terminal, with Python, SQLite and optimistic locking.
- [FRRe-DS/2026-02-TPI](https://github.com/FRRe-DS/2026-02-TPI) applies them in the course's integrative project: see [`RegisterDriverLicenseService`](https://github.com/FRRe-DS/2026-02-TPI/blob/main/src/main/java/ar/edu/utn/frre/m3/application/usecase/RegisterDriverLicenseService.java).

Sources: [IETF draft *The Idempotency-Key HTTP Header Field*](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/), [RFC 9110 §9.2.2](https://www.rfc-editor.org/rfc/rfc9110#section-9.2.2), [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457), [Stripe: idempotent requests](https://docs.stripe.com/api/idempotent_requests) and PostgreSQL 16 on [isolation](https://www.postgresql.org/docs/16/transaction-iso.html) and [explicit locking](https://www.postgresql.org/docs/16/explicit-locking.html).

## License

[MIT](LICENSE) © 2026 Grupo 2, Desarrollo de Software, UTN FRRe

The panel's typeface, Overpass, is under the [SIL Open Font License](src/main/resources/static/fonts/OFL.txt).
