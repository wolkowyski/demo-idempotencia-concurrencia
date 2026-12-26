# Material para explicar la teoría

Acompaña a la [demo completa](../README.es.md). Va de lo más simple a lo más real:

| Nivel | Qué es | Cómo se corre |
|---|---|---|
| [`casos_basicos.py`](casos_basicos.py) | La teoría en Python puro, sin base de datos: 5 casos de idempotencia y 5 de concurrencia | `docker compose run --rm casos`, o `casos 6` para uno solo |
| [`DemoSimple.java`](DemoSimple.java) y [`demo_simple.py`](demo_simple.py) | Los dos temas juntos sobre PostgreSQL, en un solo archivo y sin frameworks. Cada cliente es un hilo | `docker compose run --rm simple` o `simple-py` |
| Demo completa ([`src/`](../src)) | La API real y el panel | `docker compose up --build --wait` |

La demo simple usa la base `postgres` del mismo servidor, así que no toca los datos de la completa. La primera vez descarga el driver de PostgreSQL.

## Los 10 casos básicos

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
| 9 | 10 | Solución optimista: versión y reintento ante conflicto, saldo final 130 |
| 10 | 9 y 10 | Punto de unión: dos reintentos simultáneos con la misma clave cobran dos veces si no hay control de concurrencia |

Los locks de los casos 8 a 10 viven en la memoria de un solo proceso. Con varias réplicas, el lock tiene que estar en la base de datos: eso muestran la demo simple y la completa.

## La transacción en SQL

Es lo que ejecuta `ReservaService`. El `lock_timeout` se fija para cada conexión en `application.yml`.

```sql
BEGIN;
  -- Tema 9: registrar la clave. Si otra transacción ya la insertó y no confirmó,
  -- esta sentencia ESPERA en el índice UNIQUE hasta su COMMIT.
  INSERT INTO idempotency_records (clave, hash, estado)
  VALUES (:clave, :sha256_del_pedido, 'EN_CURSO')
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

## Qué pasa en el código en cada caso

Orden sugerido para abrirlo: `V1__esquema.sql`, `ReservaController.java`, `ReservaService.java`, `ReservaIngenuaService.java`.

| Caso | Qué pasa en el código |
|---|---|
| 1. Reintento secuencial | La 1ª petición recorre los pasos 1 a 5 de `ReservaService`. Desde la 2ª, el `INSERT … ON CONFLICT` del paso 1 devuelve 0 filas: el hash coincide, así que vuelve `Resultado.replay(...)` con la respuesta guardada en el paso 5 |
| 2. Reintento paralelo | Las 10 llegan juntas al paso 1. Una inserta la clave; las otras 9 esperan en el `UNIQUE (clave)` hasta que la primera hace COMMIT, después ven 0 filas y hacen replay |
| 3. Clave reusada | Paso 1: la clave existe, pero `hash.equals(...)` da falso porque cambió el conductor: `ProblemaHttp.claveReusada()` responde 422 |
| 4. Versión ingenua | `ReservaIngenuaService`: los dos clientes hacen el `SELECT EXISTS` (check), los dos ven "libre", los dos esperan la pausa y los dos hacen el `INSERT` (act). No hay `UNIQUE` que los frene |
| 5. Versión corregida | Paso 2: el `SELECT … FOR UPDATE` deja pasar a uno solo. El segundo espera el lock y, cuando entra, el paso 3 ya ve la reserva del primero: `ProblemaHttp.conductorOcupado()` responde 409 |
| 6. Sin la pausa | Los mismos dos servicios con `?ventanaMs=0`: entre el check y el insert queda solo lo que tardan las consultas. La ingenua duplica si la segunda petición llega dentro de ese tiempo; la corregida no, porque el lock no depende de la pausa |

## Dónde está cada concepto

| Concepto | Dónde |
|---|---|
| Header `Idempotency-Key` obligatorio | `reserva/ReservaController.java` |
| Fingerprint: SHA-256 de los datos del pedido | `ReservaRequest.huella()` |
| Tabla de claves, `UNIQUE (clave)` | `db/migration/V1__esquema.sql` y paso 1 de `ReservaService` |
| Bloqueo pesimista `SELECT … FOR UPDATE` | Paso 2 de `ReservaService` |
| `UNIQUE (conductor_id, fecha_hora)` | `db/migration/V1__esquema.sql` |
| Versión ingenua (check-then-act) | `reserva/ReservaIngenuaService.java` |
| Vencimiento de las claves (24 h) | `soporte/PurgaIdempotencia.java` |
| Respuestas `problem+json` | `soporte/ProblemaHttp.java` y `soporte/ManejadorErrores.java` |
| `lock_timeout` | `application.yml` (`connection-init-sql`) |
| Tiempo de cada paso (`Server-Timing`) | `soporte/Cronometro.java` |
| Panel visual | `resources/static/`: casos en `casos.js`, repetición en `guion.js` y `escena.js`; endpoints en `soporte/PanelController.java` |

## Probar a mano

"Probar a mano", en el panel, arma una petición, la repite, le cambia los datos, le quita la clave o manda varias copias juntas. Todo lo que mandás queda en una lista, para comparar. Con `curl`:

```bash
curl -i -X POST http://localhost:8080/reservas \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: "8e03978e-40d5-43e8-bc93-6894a57f9324"' \
  -d '{"clienteId": 42, "conductorId": 7, "fechaHora": "2026-11-12T18:00:00"}'
```

Repetir lo mismo devuelve el mismo `201` con `Idempotent-Replayed: true`. Cambiar `conductorId` da `422` y quitar el header da `400`.

```bash
# La tabla de claves
docker compose exec db psql -U demo -d demo \
  -c "SELECT clave, estado, status_http, creado_en FROM idempotency_records;"

# Los logs en vivo
docker compose logs -f app
```

PostgreSQL queda en `localhost:5433`, con usuario, contraseña y base `demo`.
