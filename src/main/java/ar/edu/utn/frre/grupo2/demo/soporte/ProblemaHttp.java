package ar.edu.utn.frre.grupo2.demo.soporte;

import org.springframework.http.HttpStatus;

/**
 * Error que la API devuelve como application/problem+json (RFC 9457).
 * Los títulos "missing" y "already used" son los del draft IETF Idempotency-Key, sección 2.7.
 */
public class ProblemaHttp extends RuntimeException {

    private final HttpStatus status;
    private final String titulo;

    private ProblemaHttp(HttpStatus status, String titulo, String detalle) {
        super(detalle);
        this.status = status;
        this.titulo = titulo;
    }

    public static ProblemaHttp claveFaltante() {
        return new ProblemaHttp(HttpStatus.BAD_REQUEST, "Idempotency-Key is missing",
                "Esta operación requiere el header Idempotency-Key.");
    }

    public static ProblemaHttp claveInvalida() {
        return new ProblemaHttp(HttpStatus.BAD_REQUEST, "Idempotency-Key is invalid",
                "La Idempotency-Key debe tener entre 8 y 255 caracteres: letras, números, '-', '_', '.' o ':'. "
                        + "Se recomienda un UUID.");
    }

    public static ProblemaHttp claveReusada() {
        return new ProblemaHttp(HttpStatus.UNPROCESSABLE_CONTENT, "Idempotency-Key is already used",
                "La Idempotency-Key ya se usó con un body distinto. Una operación nueva necesita una clave nueva.");
    }

    /** Se superó lock_timeout. El lock puede ser el de la clave o el del conductor: el título no elige uno. */
    public static ProblemaHttp peticionEnCurso() {
        return new ProblemaHttp(HttpStatus.CONFLICT, "Petición en curso",
                "Otra petición con la misma Idempotency-Key o el mismo conductor todavía no terminó. "
                        + "Reintentá en unos segundos con la misma clave.");
    }

    public static ProblemaHttp conductorOcupado() {
        return new ProblemaHttp(HttpStatus.CONFLICT, "Conductor ocupado",
                "El conductor ya tiene una reserva en ese horario.");
    }

    public static ProblemaHttp conductorInexistente(Long conductorId) {
        return new ProblemaHttp(HttpStatus.NOT_FOUND, "Conductor inexistente",
                conductorId == null ? "No existe el conductor indicado." : "No existe el conductor " + conductorId + ".");
    }

    public static ProblemaHttp bodyInvalido(String detalle) {
        return new ProblemaHttp(HttpStatus.BAD_REQUEST, "Body inválido", detalle);
    }

    public HttpStatus status() {
        return status;
    }

    public String titulo() {
        return titulo;
    }
}
