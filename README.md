<div align="center">

<img src="docs/img/logo.svg" alt="Two cars and one place to park" width="120">

# Idempotency and concurrency

**A booking API that does not repeat a reservation, and does not give the same driver to two people.**

It runs on Spring Boot and a real PostgreSQL, and has a panel that replays each request in slow motion:<br>every car is a request, and the place to park is the driver at 18:00.

<a href="#on-windows"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/en/download-windows-dark.svg"><img src="docs/img/en/download-windows-light.svg" alt="Run on Windows" height="46"></picture></a>
<a href="#on-linux-and-macos"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/en/download-linux-dark.svg"><img src="docs/img/en/download-linux-light.svg" alt="Run on Linux" height="46"></picture></a>

<a href="https://github.com/wolkowyski/demo-idempotencia-concurrencia/releases/latest"><img src="https://img.shields.io/github/v/release/wolkowyski/demo-idempotencia-concurrencia?style=flat-square&color=2f81f7&label=version" alt="version"></a>
<a href="https://github.com/wolkowyski/demo-idempotencia-concurrencia/actions/workflows/demo.yml"><img src="https://img.shields.io/github/actions/workflow/status/wolkowyski/demo-idempotencia-concurrencia/demo.yml?branch=main&style=flat-square&label=tests" alt="tests"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6e7681?style=flat-square" alt="license: MIT"></a>

<img src="https://img.shields.io/badge/Java%2021-ED8B00?style=flat-square&logo=openjdk&logoColor=white" alt="Java 21">
<img src="https://img.shields.io/badge/Spring%20Boot-6DB33F?style=flat-square&logo=springboot&logoColor=white" alt="Spring Boot">
<img src="https://img.shields.io/badge/PostgreSQL%2016-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 16">
<img src="https://img.shields.io/badge/Flyway-CC0200?style=flat-square&logo=flyway&logoColor=white" alt="Flyway">
<img src="https://img.shields.io/badge/JavaScript-8A6100?style=flat-square&logo=javascript&logoColor=white" alt="JavaScript">
<img src="https://img.shields.io/badge/JUnit%205-25A162?style=flat-square&logo=junit5&logoColor=white" alt="JUnit 5">
<img src="https://img.shields.io/badge/Testcontainers-291A3F?style=flat-square" alt="Testcontainers">
<img src="https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker">
<img src="https://img.shields.io/badge/GitHub%20Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white" alt="GitHub Actions">

**English** · [Español](README.es.md)

[The problem](#-the-problem) &nbsp;·&nbsp;
[What it does](#-what-it-does) &nbsp;·&nbsp;
[Installation](#-installation) &nbsp;·&nbsp;
[The six cases](#-the-six-cases) &nbsp;·&nbsp;
[How it works](#-how-it-works) &nbsp;·&nbsp;
[Limits](#-limits) &nbsp;·&nbsp;
[Context](#-context)

<picture>
  <source media="(max-width: 600px)" srcset="docs/img/en/panel-phone.webp">
  <img src="docs/img/en/panel.webp" alt="Slow motion seen from above: without locks two cars end up in the same place; with a lock the second one waits at the barrier and leaves with a 409" width="100%">
</picture>

<sub>Cases 4 and 5: the same two requests, first without locks and then with them.</sub>

</div>

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/problem-dark.svg"><img src="docs/img/icons/problem-light.svg" alt="" width="26" align="absmiddle"></picture> The problem

Both happen in a single operation, `POST /reservas` (*create a reservation*):

| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/branch-dark.svg"><img src="docs/img/icons/branch-light.svg" alt="" width="36" align="absmiddle"></picture><br>The client sends it again | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/activity-dark.svg"><img src="docs/img/icons/activity-light.svg" alt="" width="36" align="absmiddle"></picture><br>Two people want the same |
|:---:|:---:|
| The answer takes too long, somebody clicks twice or a proxy resends. The server does not know it is the same request, and books again. | Both ask at the same moment, both see the driver free and both book. No one gets an error, so nobody finds out. |

The second one is easy to miss: it needs two requests about a millisecond apart, so the tests pass, and it shows up with real users. A transaction does not prevent it either: the version with the bug is `@Transactional` too.

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/what-dark.svg"><img src="docs/img/icons/what-light.svg" alt="" width="26" align="absmiddle"></picture> What it does

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/img/en/race-phone-dark.svg">
  <source media="(max-width: 600px)" srcset="docs/img/en/race-phone-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/en/race-dark.svg">
  <img src="docs/img/en/race-light.svg" alt="Without locks both clients see the driver free and both book. With the lock, the second one waits, looks again and gets a 409" width="100%">
</picture>

- **Repeated requests:** the client sends an `Idempotency-Key` header, and the API stores it under `UNIQUE (clave)`. A retry gets the answer that was stored, and the reservation is created once.
- **Requests at the same time:** `SELECT … FOR UPDATE` locks the row of the driver. The second request waits, looks when the first one has finished and gets a `409`. `UNIQUE (conductor_id, fecha_hora)` backs it up.

Everything runs in one PostgreSQL transaction. The lock is in the database and not in a Java `synchronized` block, so it also works with several copies of the API.

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/install-dark.svg"><img src="docs/img/icons/install-light.svg" alt="" width="26" align="absmiddle"></picture> Installation

Only Docker is needed: Java, Maven and PostgreSQL run inside the containers.

### On Windows

With [Docker Desktop](https://www.docker.com/products/docker-desktop/) open, in PowerShell:

```powershell
git clone https://github.com/wolkowyski/demo-idempotencia-concurrencia.git
cd demo-idempotencia-concurrencia
docker compose up --build --wait
start http://localhost:8080
```

### On Linux and macOS

```bash
git clone https://github.com/wolkowyski/demo-idempotencia-concurrencia.git
cd demo-idempotencia-concurrencia
docker compose up --build --wait
bash demo.sh      # cases 1 to 5 in the terminal
```

Open [localhost:8080](http://localhost:8080), pick a case and run it. `docker compose down -v` stops everything and deletes the database. On Windows, `bash demo.sh` works from Git Bash.

<details>
<summary><b>Settings</b></summary>

| What it controls | Default |
|---|---|
| The connection to PostgreSQL<br>`DB_URL`, `DB_USER`, `DB_PASSWORD` | the one of the demo |
| Pause between looking and booking, up to 2000 ms. `?ventanaMs=` changes it for one request<br>`VENTANA_CARRERA_MS` | `300` |
| Longest wait for a lock before answering `409`<br>`LOCK_TIMEOUT_MS` | `5000` |
| How long the keys are kept<br>`IDEMPOTENCIA_TTL_HORAS` | `24` |
| Time between purges of old keys<br>`IDEMPOTENCIA_PURGA_MS` | `3600000` |

Each version publishes the API as `ghcr.io/wolkowyski/demo-idempotencia-concurrencia`. It needs a PostgreSQL and the three `DB_*` variables.

</details>

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/features-dark.svg"><img src="docs/img/icons/features-light.svg" alt="" width="26" align="absmiddle"></picture> The six cases

| Case | What is sent | Result |
|---|---|---|
| **1** | 10 equal requests, one after another | 1 reservation. The other 9 get the stored answer |
| **2** | The same 10 at once | 1 reservation. The other 9 wait for it |
| **3** | A key already used, with another driver | `422`, nothing created |
| **4** | Two clients, same driver, without locks | The bug: two `201`, the driver booked twice |
| **5** | The same two, with the lock | One `201` and one `409` |
| **6** | 100 races without the pause that helps to see it | The version with the bug still fails; the fixed one, never |

### What if it arrives ten times at once?

<picture>
  <source media="(max-width: 600px)" srcset="docs/img/en/case-2-phone.webp">
  <img src="docs/img/en/case-2.webp" alt="Case 2: one car holds the driver, five wait at the barrier of the key and four have not left yet" width="100%">
</picture>

One attempt does the work and the others wait for its commit at the barrier of `UNIQUE (clave)`. Then each one takes a copy of the answer. The last four are still in the queue of the browser, which opens six connections at a time.

### Does it really happen, or only with the pause?

<picture>
  <source media="(max-width: 600px)" srcset="docs/img/en/case-6-phone.webp">
  <img src="docs/img/en/case-6.webp" alt="Case 6: each place is a race. The version with the bug has two cars in the same place when the requests arrive together or 1 ms apart; the fixed one never does" width="100%">
</picture>

Each place is a race for a different time, with 0, 1, 2 or 5 ms between the two requests. Two cars in the same place are two reservations for the same driver. Here it failed every time they arrived together, and some of the times they were 1 ms apart: that is why a test can pass a hundred times and the bug still be there.

### How do I see what happened?

A run takes about 300 ms, too fast to follow, so the panel replays it in slow motion. The API measures each step and sends the times in the standard `Server-Timing` header, and those are the times the replay uses. Only the driving between two points is added.

<table><tr><td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/activity-dark.svg"><img src="docs/img/icons/activity-light.svg" alt="" width="22" align="absmiddle"></picture> &nbsp;<b>Any&nbsp;moment</b></td><td>The slider and the list of steps move the scene.</td></tr><tr><td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/bars-dark.svg"><img src="docs/img/icons/bars-light.svg" alt="" width="22" align="absmiddle"></picture> &nbsp;<b>Timeline</b></td><td>How long each request worked and how long it waited, to scale.</td></tr><tr><td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/terminal-dark.svg"><img src="docs/img/icons/terminal-light.svg" alt="" width="22" align="absmiddle"></picture> &nbsp;<b>One&nbsp;request</b></td><td>Its steps with their SQL, the message and the answer, ready to copy as <code>curl</code>.</td></tr><tr><td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/notes-dark.svg"><img src="docs/img/icons/notes-light.svg" alt="" width="22" align="absmiddle"></picture> &nbsp;<b>By&nbsp;hand</b></td><td>Any other request, up to ten copies at once. Everything you send stays in a list, so you can compare.</td></tr></table>

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/how-dark.svg"><img src="docs/img/icons/how-light.svg" alt="" width="26" align="absmiddle"></picture> How it works

The whole flow is in [`ReservaService`](src/main/java/ar/edu/utn/frre/grupo2/demo/reserva/ReservaService.java), in five commented steps:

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

<details>
<summary><b>Every answer</b></summary>

| Status | When |
|---|---|
| `201` | Reservation created (`Idempotent-Replayed: false`), or the stored answer of an equal request (`true`) |
| `400` | `Idempotency-Key` missing or malformed, or an invalid body |
| `404` | The driver does not exist |
| `409` | The driver is taken at that time, or another request held the lock for longer than `LOCK_TIMEOUT_MS` |
| `422` | The key was already used with a different body |

The errors are `application/problem+json` (RFC 9457).

</details>

<details>
<summary><b>The rules of the key</b></summary>

- It is required, 8 to 255 characters long, with letters, digits and `- _ . :`. A UUID works. Quotes around it are accepted, as in the IETF draft.
- Only successful answers are stored. After a `409` or a `404` the key is free again, so the client can retry with it.
- An hourly job deletes the keys older than 24 hours. After that, the same key counts as new.

</details>

<details>
<summary><b>The tables</b></summary>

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
<summary><b>How the code is organized</b></summary>

```text
src/main/java/…/demo/
  reserva/       the controller and the two versions of the service, fixed and naive
  soporte/       errors, step times, key purge and the endpoints of the panel
src/main/resources/
  db/migration/  tables, UNIQUE constraints and sample drivers
  static/        the panel, one file per part of the screen
explicacion/     study guide and standalone scripts
demo.sh          cases 1 to 5 from the terminal
```

The panel is plain HTML, CSS and JavaScript. `api.js` sends and measures, `guion.js` turns the times into a script, `escena.js` draws it, and `panel.js` joins the parts.

</details>

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/limits-dark.svg"><img src="docs/img/icons/limits-light.svg" alt="" width="26" align="absmiddle"></picture> Limits

- **The window of the race is wider on purpose.** A pause of 300 ms makes case 4 fail every time. The fixed version has the same pause, inside the lock. Case 6 removes it.
- **The ones that wait hold a connection.** Bookings for one driver run one at a time, so a queue that is long enough ends in `409`.
- **The times are exact.** 18:00 and 18:01 are different places: there is no length of the trip, and no time zone.
- **It is a demo, not a service.** There is no login, so the keys do not belong to a client, and `POST /demo/reset` empties the tables. The ports are only open to your own computer.

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/dev-dark.svg"><img src="docs/img/icons/dev-light.svg" alt="" width="26" align="absmiddle"></picture> Contributing

```bash
./mvnw verify     # starts the API and a PostgreSQL; needs Java 21 and Docker
bash demo.sh      # against the running demo, with curl and psql
```

The [tests](src/test/java/ar/edu/utn/frre/grupo2/demo/ReservationFlowTest.java) release their threads at the same instant and check each case twice: by HTTP and with a query to the database. On Windows, `mvnw.cmd verify`. GitHub Actions runs both and the scripts of the theory with every change.

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/report-dark.svg"><img src="docs/img/icons/report-light.svg" alt="" width="26" align="absmiddle"></picture> Context

Research project by **Group 2** for *Desarrollo de Software* (Software Development), Information Systems Engineering, UTN Facultad Regional Resistencia, 2026. The topics were idempotency and deduplication (9), and race conditions and concurrency control (10). This repository was written by [Braian Wolkowyski](https://github.com/wolkowyski), member of the group.

- [`explicacion/`](explicacion/README.md) has ten small Python examples of the theory, the same demo in a single Java or Python file and a guide to where each concept is. It is in Spanish.
- [tp-investigacion-grupo2-ds](https://github.com/wolkowyski/tp-investigacion-grupo2-ds) shows the same topics step by step in the terminal, with SQLite and optimistic locking.
- [FRRe-DS/2026-02-TPI](https://github.com/FRRe-DS/2026-02-TPI) applies them in the integrative project of the course.

Sources: [IETF draft *Idempotency-Key*](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/), [RFC 9110 §9.2.2](https://www.rfc-editor.org/rfc/rfc9110#section-9.2.2), [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457), [Stripe](https://docs.stripe.com/api/idempotent_requests), PostgreSQL 16: [isolation](https://www.postgresql.org/docs/16/transaction-iso.html), [locks](https://www.postgresql.org/docs/16/explicit-locking.html).

## <picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/icons/license-dark.svg"><img src="docs/img/icons/license-light.svg" alt="" width="26" align="absmiddle"></picture> License

[MIT](LICENSE) © 2026 Grupo 2, Desarrollo de Software, UTN FRRe

The typeface of the panel, Overpass, is under the [SIL Open Font License](src/main/resources/static/fonts/OFL.txt).

<sub>The pictures were recorded from the running API.</sub>
