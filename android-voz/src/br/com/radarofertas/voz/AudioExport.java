package br.com.radarofertas.voz;

import java.io.*;

/** Cópia e releitura integral: sucesso só após conferir exatamente o WAV gerado. */
public final class AudioExport {
    private AudioExport() {}
    public interface OpenInput { InputStream open() throws IOException; }
    public interface OpenOutput { OutputStream open() throws IOException; }

    public static long writeVerified(File source, OpenOutput destination, OpenInput readBack) throws IOException {
        WavCheck.validate(source);
        try (InputStream in = new FileInputStream(source); OutputStream out = destination.open()) {
            if (out == null) throw new IOException("Não foi possível escrever o WAV.");
            byte[] bytes = new byte[8192];
            int n;
            while ((n = in.read(bytes)) != -1) out.write(bytes, 0, n);
            out.flush();
        }
        return verify(source, readBack);
    }

    public static long verify(File source, OpenInput readBack) throws IOException {
        WavCheck.validate(source);
        long expected = source.length(), count = 0;
        try (InputStream in = new BufferedInputStream(new FileInputStream(source));
             InputStream raw = readBack.open()) {
            if (raw == null) throw new IOException("Não foi possível reler o WAV salvo.");
            BufferedInputStream actual = new BufferedInputStream(raw);
            int a;
            while ((a = in.read()) != -1) {
                int b = actual.read();
                if (b == -1) throw new IOException(count == 0
                        ? "O WAV salvo está vazio (0 bytes)." : "O WAV salvo está incompleto.");
                if (a != b) throw new IOException("O WAV salvo difere do áudio gerado.");
                count++;
            }
            if (actual.read() != -1 || count != expected)
                throw new IOException("O tamanho do WAV salvo não corresponde ao original.");
        }
        return count;
    }
}
