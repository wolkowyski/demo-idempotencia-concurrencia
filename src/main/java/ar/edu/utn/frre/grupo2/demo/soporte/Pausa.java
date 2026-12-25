package ar.edu.utn.frre.grupo2.demo.soporte;

/**
 * Pausa artificial entre el "check" y el "act" (300 ms por defecto).
 * Sin ella la ventana dura alrededor de 1 ms y la doble reserva depende de que las dos
 * peticiones lleguen casi juntas (caso 6). Con la pausa, el caso 4 se reproduce siempre.
 */
public final class Pausa {

    /** Tope para que un cliente no pueda retener una conexión con una pausa larga. */
    private static final long MAXIMO_MS = 2000;

    private Pausa() {
    }

    public static void de(long milisegundos) {
        if (milisegundos <= 0) {
            return;
        }
        try {
            Thread.sleep(Math.min(milisegundos, MAXIMO_MS));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }
}
