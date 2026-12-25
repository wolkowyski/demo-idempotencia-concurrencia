package ar.edu.utn.frre.grupo2.demo.soporte;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.context.annotation.RequestScope;

import java.util.Locale;

/**
 * Mide cuánto tarda cada paso de la reserva y lo publica en el header estándar Server-Timing.
 * El panel lo usa para dibujar qué parte de una petición fue espera y qué parte fue trabajo.
 * Hay uno por petición, así que no comparte estado entre hilos.
 */
@Component
@RequestScope
public class Cronometro {

    private final HttpServletResponse response;
    private long desde;

    public Cronometro(HttpServletResponse response) {
        this.response = response;
    }

    public void empezar() {
        desde = System.nanoTime();
    }

    /** Cierra el paso que estaba corriendo; el siguiente arranca acá. */
    public void paso(String nombre) {
        long ahora = System.nanoTime();
        response.addHeader("Server-Timing", String.format(Locale.ROOT, "%s;dur=%.1f", nombre, (ahora - desde) / 1e6));
        desde = ahora;
    }
}
