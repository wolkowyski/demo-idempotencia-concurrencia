package ar.edu.utn.frre.grupo2.demo;

import ar.edu.utn.frre.grupo2.demo.soporte.PurgaIdempotencia;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Cases 1 to 5 of the demo (the same ones demo.sh and the panel run), as JUnit tests
 * against the real API and a real PostgreSQL started by Testcontainers.
 * Every case is checked twice: through the HTTP responses and with a direct query to the database.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "LOCK_TIMEOUT_MS=2000")
@Testcontainers
class ReservationFlowTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    private static final String SLOT = "2026-11-12T18:00:00";

    @LocalServerPort
    int port;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    PlatformTransactionManager transactions;

    @Autowired
    PurgaIdempotencia purge;

    private final HttpClient http = HttpClient.newHttpClient();

    @BeforeEach
    void emptyTables() {
        jdbc.execute("TRUNCATE reservas, reservas_ingenuas, idempotency_records RESTART IDENTITY");
    }

    @Test
    @DisplayName("Caso 1 · 10 reintentos secuenciales con la misma clave crean una sola reserva")
    void sequentialRetriesCreateOneReservation() throws Exception {
        List<HttpResponse<String>> responses = new ArrayList<>();
        for (int i = 0; i < 10; i++) {
            responses.add(post("/reservas", "caso1-clave", body(42, 1)));
        }

        assertThat(responses).allSatisfy(r -> assertThat(r.statusCode()).isEqualTo(201));
        assertThat(replayed(responses.getFirst())).isFalse();
        assertThat(responses.subList(1, 10)).allSatisfy(r -> assertThat(replayed(r)).isTrue());
        assertThat(responses.getLast().body()).isEqualTo(responses.getFirst().body());
        assertThat(reservationsFor(1)).isEqualTo(1);
    }

    @Test
    @DisplayName("Caso 2 · 10 reintentos en paralelo con la misma clave: uno crea y nueve hacen replay")
    void parallelRetriesCreateOneReservation() throws Exception {
        List<HttpResponse<String>> responses = simultaneously(10, i -> post("/reservas", "caso2-clave", body(42, 2)));

        assertThat(responses).allSatisfy(r -> assertThat(r.statusCode()).isEqualTo(201));
        assertThat(responses.stream().filter(r -> !replayed(r)).count()).isEqualTo(1);
        assertThat(reservationsFor(2)).isEqualTo(1);
    }

    @Test
    @DisplayName("Caso 3 · reusar la clave con otro body responde 422 y no crea nada")
    void reusedKeyWithAnotherBodyIsRejected() throws Exception {
        HttpResponse<String> original = post("/reservas", "caso3-clave", body(42, 3));
        HttpResponse<String> reused = post("/reservas", "caso3-clave", body(42, 6));

        assertThat(original.statusCode()).isEqualTo(201);
        assertThat(reused.statusCode()).isEqualTo(422);
        assertThat(reused.headers().firstValue("Content-Type")).hasValueSatisfying(
                type -> assertThat(type).startsWith("application/problem+json"));
        assertThat(reservationsFor(6)).isZero();
    }

    @Test
    @DisplayName("Caso 4 · la versión ingenua asigna dos veces al mismo conductor (bug reproducido)")
    void naiveVersionDoubleBooks() throws Exception {
        List<HttpResponse<String>> responses = simultaneously(2, i -> post("/ingenuo/reservas", null, body(101 + i, 4)));

        assertThat(responses).allSatisfy(r -> assertThat(r.statusCode()).isEqualTo(201));
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM reservas_ingenuas WHERE conductor_id = 4", Integer.class)).isEqualTo(2);
    }

    @Test
    @DisplayName("Caso 5 · la versión corregida deja pasar a uno solo: 201 y 409")
    void fixedVersionLetsOnlyOneThrough() throws Exception {
        List<HttpResponse<String>> responses = simultaneously(2, i -> post("/reservas", "caso5-cliente-" + i, body(101 + i, 5)));

        assertThat(responses).extracting(HttpResponse::statusCode).containsExactlyInAnyOrder(201, 409);
        assertThat(reservationsFor(5)).isEqualTo(1);
    }

    @Test
    @DisplayName("Server-Timing separa la espera del trabajo: el 409 esperó al conductor y el 201 no")
    void serverTimingShowsWhoWaited() throws Exception {
        List<HttpResponse<String>> responses = simultaneously(2, i -> post("/reservas", "tiempos-cliente-" + i, body(101 + i, 5)));

        for (HttpResponse<String> response : responses) {
            String steps = String.join(", ", response.headers().allValues("Server-Timing"));
            double waited = Double.parseDouble(steps.replaceAll(".*conductor;dur=([\\d.]+).*", "$1"));
            if (response.statusCode() == 201) {
                assertThat(steps).containsSubsequence("clave", "conductor", "verificar", "pausa", "crear", "guardar");
                assertThat(waited).isLessThan(150);
            } else {
                assertThat(steps).contains("verificar").doesNotContain("crear");
                assertThat(waited).isGreaterThan(150);
            }
        }
    }

    @Test
    @DisplayName("Sin la pausa la versión corregida tampoco duplica: 10 carreras, 10 reservas")
    void fixedVersionDoesNotDependOnThePause() throws Exception {
        for (int driver = 1; driver <= 10; driver++) {
            int id = driver;
            simultaneously(2, i -> post("/reservas?ventanaMs=0", "sin-pausa-" + id + "-" + i, body(101 + i, id)));
        }

        assertThat(jdbc.queryForObject("SELECT count(*) FROM reservas", Integer.class)).isEqualTo(10);
    }

    @Test
    @DisplayName("ventanaMs cambia la pausa de una petición; si no es un número responde 400")
    void raceWindowCanBeChangedPerRequest() throws Exception {
        String steps = String.join(", ", post("/reservas?ventanaMs=0", "sin-la-pausa", body(42, 7)).headers().allValues("Server-Timing"));

        assertThat(Double.parseDouble(steps.replaceAll(".*pausa;dur=([\\d.]+).*", "$1"))).isLessThan(100);
        assertThat(post("/reservas?ventanaMs=mucho", "ventana-invalida", body(42, 8)).statusCode()).isEqualTo(400);
    }

    @Test
    @DisplayName("Sin Idempotency-Key responde 400")
    void missingKeyIsRejected() throws Exception {
        assertThat(post("/reservas", null, body(42, 7)).statusCode()).isEqualTo(400);
        assertThat(reservationsFor(7)).isZero();
    }

    @Test
    @DisplayName("Un conductor inexistente responde 404 y la clave no queda registrada")
    void unknownDriverIsNotFound() throws Exception {
        assertThat(post("/reservas", "clave-conductor-99", body(42, 99)).statusCode()).isEqualTo(404);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM idempotency_records", Integer.class)).isZero();
    }

    @Test
    @DisplayName("Una operación rechazada no gasta la clave: el reintento se procesa de nuevo")
    void rejectedRequestDoesNotUseUpTheKey() throws Exception {
        post("/reservas", "clave-del-primero", body(101, 8));
        assertThat(post("/reservas", "clave-del-segundo", body(102, 8)).statusCode()).isEqualTo(409);

        jdbc.update("DELETE FROM reservas WHERE conductor_id = 8");
        HttpResponse<String> retry = post("/reservas", "clave-del-segundo", body(102, 8));

        assertThat(retry.statusCode()).isEqualTo(201);
        assertThat(replayed(retry)).isFalse();
    }

    @Test
    @DisplayName("La purga borra solo las claves vencidas")
    void purgeDeletesOnlyExpiredKeys() throws Exception {
        post("/reservas", "clave-vencida", body(42, 7));
        post("/reservas", "clave-vigente", body(42, 8));
        jdbc.update("UPDATE idempotency_records SET creado_en = now() - interval '25 hours' WHERE clave = 'clave-vencida'");

        purge.purgar();

        assertThat(jdbc.queryForList("SELECT clave FROM idempotency_records", String.class)).containsExactly("clave-vigente");
    }

    @Test
    @DisplayName("Si el conductor sigue bloqueado al vencer lock_timeout responde 409, sin culpar a la clave")
    void lockTimeoutIsAConflict() throws Exception {
        HttpResponse<String> response = new TransactionTemplate(transactions).execute(tx -> {
            jdbc.queryForList("SELECT id FROM conductores WHERE id = 9 FOR UPDATE");
            try {
                return post("/reservas", "clave-que-espera", body(42, 9));
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        });

        assertThat(response.statusCode()).isEqualTo(409);
        assertThat(response.body()).contains("Petición en curso");
        assertThat(reservationsFor(9)).isZero();
    }

    @Test
    @DisplayName("UNIQUE (conductor_id, fecha_hora) rechaza el duplicado aunque nadie tome el lock")
    void uniqueConstraintIsTheSafetyNet() {
        String insert = "INSERT INTO reservas (cliente_id, conductor_id, fecha_hora) VALUES (?, 10, '2026-11-12 18:00')";
        jdbc.update(insert, 101);

        assertThatThrownBy(() -> jdbc.update(insert, 102)).isInstanceOf(DuplicateKeyException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"corta", "clave con espacios", "clave/con/barras"})
    @DisplayName("Una Idempotency-Key con formato inválido responde 400")
    void malformedKeyIsRejected(String key) throws Exception {
        assertThat(post("/reservas", key, body(42, 7)).statusCode()).isEqualTo(400);
        assertThat(reservationsFor(7)).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "no es JSON",
            """
            {"clienteId": 42, "conductorId": 7}""",
            """
            {"clienteId": 42, "conductorId": 7.9, "fechaHora": "2026-11-12T18:00:00"}""",
            """
            {"clienteId": 42, "conductorId": 7, "fechaHora": "+300000-01-01T00:00:00"}"""})
    @DisplayName("Un body inválido responde 400 y no reserva nada")
    void invalidBodyIsRejected(String json) throws Exception {
        HttpResponse<String> response = post("/reservas", "clave-body-invalido", json);

        assertThat(response.statusCode()).isEqualTo(400);
        assertThat(response.body()).contains("Body inválido");
        assertThat(reservationsFor(7)).isZero();
    }

    @Test
    @DisplayName("Los errores de Spring también salen como problem+json")
    void frameworkErrorsAreProblemJson() throws Exception {
        HttpResponse<String> response = http.send(
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/reservas")).GET().build(),
                HttpResponse.BodyHandlers.ofString());

        assertThat(response.statusCode()).isEqualTo(405);
        assertThat(response.headers().firstValue("Content-Type")).contains("application/problem+json");
    }

    // ── helpers ───────────────────────────────────────────────────────────────

    private HttpResponse<String> post(String path, String idempotencyKey, String json) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json));
        if (idempotencyKey != null) {
            request.header("Idempotency-Key", "\"" + idempotencyKey + "\"");
        }
        return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private static String body(long clientId, long driverId) {
        return """
                {"clienteId": %d, "conductorId": %d, "fechaHora": "%s"}""".formatted(clientId, driverId, SLOT);
    }

    private static boolean replayed(HttpResponse<String> response) {
        return response.headers().firstValue("Idempotent-Replayed").map(Boolean::parseBoolean).orElse(false);
    }

    private int reservationsFor(long driverId) {
        return jdbc.queryForObject("SELECT count(*) FROM reservas WHERE conductor_id = ?", Integer.class, driverId);
    }

    /** Sends n requests released at the same instant, so they really race inside PostgreSQL. */
    private static List<HttpResponse<String>> simultaneously(int n, Request request) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        try (ExecutorService pool = Executors.newFixedThreadPool(n)) {
            List<Future<HttpResponse<String>>> futures = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                int index = i;
                Callable<HttpResponse<String>> task = () -> {
                    start.await();
                    return request.send(index);
                };
                futures.add(pool.submit(task));
            }
            start.countDown();
            List<HttpResponse<String>> responses = new ArrayList<>();
            for (Future<HttpResponse<String>> future : futures) {
                responses.add(future.get());
            }
            return responses;
        }
    }

    @FunctionalInterface
    private interface Request {
        HttpResponse<String> send(int index) throws Exception;
    }
}
