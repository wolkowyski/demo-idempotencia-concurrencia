# Idempotencia y control de concurrencia

[English](README.md) · **Español**

[![CI](https://github.com/wolkowyski/demo-idempotencia-concurrencia/actions/workflows/demo.yml/badge.svg)](https://github.com/wolkowyski/demo-idempotencia-concurrencia/actions/workflows/demo.yml)
[![Release](https://img.shields.io/github/v/release/wolkowyski/demo-idempotencia-concurrencia)](https://github.com/wolkowyski/demo-idempotencia-concurrencia/releases/latest)
[![Java](https://img.shields.io/badge/Java-21-ED8B00?logo=openjdk&logoColor=white)](https://openjdk.org/)
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.2-6DB33F?logo=springboot&logoColor=white)](https://spring.io/projects/spring-boot)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Una API de reservas que no duplica cuando el cliente reintenta y no asigna el mismo conductor a dos clientes que lo piden en el mismo momento. Usa el header `Idempotency-Key`, `SELECT … FOR UPDATE` y restricciones `UNIQUE` sobre un PostgreSQL real.

![Repetición en cámara lenta vista desde arriba: sin bloqueo, dos autos terminan en el mismo lugar; con bloqueo, el segundo espera en la barrera y se va con un 409](docs/img/panel-es.webp)

*Casos 4, 5 y 6 en el panel, grabados con la API corriendo. Cada auto es una petición, y el lugar para estacionar es el conductor a las 18:00.*

## Los dos problemas

Los dos aparecen en una sola operación, `POST /reservas`:

| Problema | Sin control | Cómo se resuelve |
|---|---|---|
| Reintentos por un timeout, un doble clic o un proxy que reenvía | La misma reserva se crea varias veces | La clave se guarda con `UNIQUE (clave)`. Un reintento recibe la respuesta guardada; la misma clave con otro body recibe `422` |
| Condición de carrera (check-then-act) | Dos clientes ven al conductor libre y los dos reservan | `SELECT … FOR UPDATE` bloquea la fila del conductor y `UNIQUE (conductor_id, fecha_hora)` queda de respaldo. Un cliente recibe `201` y el otro `409` |

Todo corre en una sola transacción de PostgreSQL. Como el lock está en la base y no en un `synchronized` de Java, también vale con varias copias de la API corriendo.

## Probalo

Solo hace falta Docker. Java y Maven corren dentro de los contenedores.

```bash
git clone https://github.com/wolkowyski/demo-idempotencia-concurrencia.git
cd demo-idempotencia-concurrencia
docker compose up --build --wait
```

Abrí **http://localhost:8080**, elegí un caso y ejecutalo. `bash demo.sh` corre los casos 1 a 5 en la terminal, y `docker compose down -v` apaga todo y borra la base.

## Los seis casos

| Caso | Qué se manda | Resultado |
|---|---|---|
| 1. Reintento secuencial | 10 peticiones idénticas, una tras otra, misma clave | 1 reserva. Las otras 9 reciben el mismo `201` con `Idempotent-Replayed: true` |
| 2. Reintento paralelo | Las mismas 10 peticiones a la vez | 1 reserva. Las otras 9 esperan el primer commit y reciben su respuesta |
| 3. Clave reusada | Misma clave, otro conductor | `422`, no se crea nada |
| 4. Versión ingenua | 2 clientes, mismo conductor y horario, en `POST /ingenuo/reservas` | El bug: los dos reciben `201` y el conductor queda reservado dos veces |
| 5. Versión corregida | La misma carrera en `POST /reservas` | Un `201` y un `409`, 1 reserva |
| 6. Sin la pausa | 100 carreras sin la pausa artificial, con 0 a 5 ms entre las dos peticiones | La ingenua duplica cuando llegan a 1 ms o menos, aproximadamente; la corregida, nunca |

La versión ingenua también es `@Transactional`. Una transacción en `READ COMMITTED`, el nivel por defecto de PostgreSQL, no evita la carrera.

## El panel

![Caso 2 desde arriba: un auto tiene al conductor, cinco esperan en la barrera del UNIQUE y cuatro todavía no salieron](docs/img/case-2-es.png)

*Caso 2. Un intento hace el trabajo, cinco esperan su commit en la barrera del `UNIQUE (clave)` y cuatro siguen en la cola del navegador, que abre seis conexiones a la vez. `demo.sh` manda los diez juntos.*

Una corrida dura unos 300 ms, demasiado rápido para seguirla, así que el panel la repite en cámara lenta. La API mide cada paso y manda los tiempos en el header estándar `Server-Timing`, y esos son los tiempos que usa la repetición. Lo único agregado es el viaje entre un punto y otro.

- La barra y la lista de pasos llevan la escena a cualquier momento.
- La línea de tiempo muestra la misma corrida a escala: cuánto trabajó y cuánto esperó cada petición.
- Al elegir una petición se ven los pasos por los que pasó, con su SQL, el mensaje y la respuesta.
- "Probar a mano" arma cualquier otra petición y manda hasta diez copias a la vez.

Está en español y en inglés, se maneja con el teclado y desde un teléfono, y es HTML, CSS y JavaScript sin dependencias.

## Cómo funciona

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
        A->>P: ¿ya hay una reserva en ese horario?
        alt ocupado
            A->>P: ROLLBACK, la clave no queda
            A-->>C: 409 Conflict
        else libre
            A->>P: INSERT reserva, guardar respuesta, COMMIT
            A-->>C: 201 Created
        end
    end
```

Todo el flujo está en [`ReservaService`](src/main/java/ar/edu/utn/frre/grupo2/demo/reserva/ReservaService.java), en cinco pasos comentados.

### Respuestas

| Status | Cuándo |
|---|---|
| `201` | Reserva creada (`Idempotent-Replayed: false`), o la respuesta guardada de una petición idéntica anterior (`true`) |
| `400` | Falta la `Idempotency-Key` o tiene un formato inválido, o el body es inválido |
| `404` | El conductor no existe |
| `409` | El conductor está ocupado en ese horario, u otra petición retuvo el lock por más de `LOCK_TIMEOUT_MS` |
| `422` | La clave ya se usó con un body distinto |

Los errores son `application/problem+json` (RFC 9457).

### Política de idempotencia

- La clave es obligatoria, tiene entre 8 y 255 caracteres y admite letras, números y `- _ . :`. Un UUID sirve. Se aceptan las comillas alrededor, como en el draft de la IETF.
- Solo se guardan las respuestas exitosas. Después de un `409` o un `404` la clave queda libre, así que el cliente puede reintentar con ella.
- Un proceso borra cada hora las claves con más de 24 horas. Después de eso, la misma clave cuenta como nueva.

## Pruebas

```bash
./mvnw verify    # 22 tests; necesita Java 21 y Docker
bash demo.sh     # 9 verificaciones contra la demo levantada, con curl y psql
```

Los [tests de JUnit](src/test/java/ar/edu/utn/frre/grupo2/demo/ReservationFlowTest.java) levantan la API completa y un PostgreSQL en un contenedor con Testcontainers. Los de carreras sueltan los hilos en el mismo instante, y cada caso se verifica por HTTP y con una consulta a la base. GitHub Actions corre las dos baterías y los scripts de la teoría en cada pull request.

## Configuración

| Variable | Valor por defecto | Qué controla |
|---|---|---|
| `DB_URL`, `DB_USER`, `DB_PASSWORD` | base local de la demo | Conexión a PostgreSQL |
| `VENTANA_CARRERA_MS` | `300` | Pausa entre la verificación y el insert, hasta 2000. `?ventanaMs=` la cambia para una petición |
| `LOCK_TIMEOUT_MS` | `5000` | Espera máxima por un lock antes de responder `409` |
| `IDEMPOTENCIA_TTL_HORAS` | `24` | Cuánto se conservan las claves |
| `IDEMPOTENCIA_PURGA_MS` | `3600000` | Tiempo entre purgas |

Cada release publica la API como `ghcr.io/wolkowyski/demo-idempotencia-concurrencia`. La imagen necesita un PostgreSQL y las tres variables `DB_*`; `compose.yaml` ya trae las dos partes.

## Estructura

```
src/main/java/…/demo/
├── reserva/      controller y las dos versiones del servicio, corregida e ingenua
└── soporte/      errores problem+json, tiempos por paso, purga de claves y endpoints del panel
src/main/resources/
├── db/migration/ tablas, restricciones UNIQUE y conductores de prueba
└── static/       el panel: casos, textos en los dos idiomas, escena y estilos
explicacion/      material para la teoría: guía de estudio y scripts sueltos
demo.sh           los casos 1 a 5 en la terminal
```

[`explicacion/`](explicacion/README.md) tiene diez ejemplos cortos de la teoría en Python, la misma demo en un solo archivo de Java o Python, y una guía de dónde está cada concepto en el código.

## Decisiones y límites

- **La ventana de carrera está agrandada a propósito.** La pausa de 300 ms hace que el caso 4 falle siempre, y la versión corregida tiene la misma pausa, con el lock tomado. El caso 6 la saca: en la máquina de estas grabaciones la ventana fue de alrededor de 1 ms, así que el bug depende de qué tan juntas lleguen las peticiones.
- **Las peticiones que esperan ocupan una conexión.** Las reservas de un mismo conductor se procesan de a una, así que una cola lo bastante larga termina en `409` cuando vence `LOCK_TIMEOUT_MS`.
- **Los horarios son exactos.** 18:00 y 18:01 son horarios distintos, no se tiene en cuenta la duración del viaje y `fechaHora` no lleva zona horaria.
- **Es una demo, no un servicio.** No hay autenticación, así que las claves no se combinan con la identidad del cliente, como sugiere la sección 5 del draft, y `POST /demo/reset` vacía las tablas. Compose publica los puertos solo en localhost.

## Contexto

Trabajo de Investigación del Grupo 2 para Desarrollo de Software, Ingeniería en Sistemas de Información, UTN Facultad Regional Resistencia, 2026. Los temas eran idempotencia y deduplicación (9), y condiciones de carrera y control de concurrencia (10).

Este repositorio lo hizo [Braian Wolkowyski](https://github.com/wolkowyski), integrante del Grupo 2.

- [tp-investigacion-grupo2-ds](https://github.com/wolkowyski/tp-investigacion-grupo2-ds) es el proyecto hermano: los mismos temas paso a paso en la terminal, con Python, SQLite y bloqueo optimista.
- [FRRe-DS/2026-02-TPI](https://github.com/FRRe-DS/2026-02-TPI) los aplica en el trabajo integrador de la materia: ver [`RegisterDriverLicenseService`](https://github.com/FRRe-DS/2026-02-TPI/blob/main/src/main/java/ar/edu/utn/frre/m3/application/usecase/RegisterDriverLicenseService.java).

Fuentes: [draft de la IETF *The Idempotency-Key HTTP Header Field*](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/), [RFC 9110 §9.2.2](https://www.rfc-editor.org/rfc/rfc9110#section-9.2.2), [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457), [Stripe: idempotent requests](https://docs.stripe.com/api/idempotent_requests) y PostgreSQL 16 sobre [aislamiento](https://www.postgresql.org/docs/16/transaction-iso.html) y [bloqueo explícito](https://www.postgresql.org/docs/16/explicit-locking.html).

## Licencia

[MIT](LICENSE) © 2026 Grupo 2, Desarrollo de Software, UTN FRRe

La letra del panel, Overpass, tiene [SIL Open Font License](src/main/resources/static/fonts/OFL.txt).
