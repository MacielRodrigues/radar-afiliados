package br.com.radarofertas.voz;
import java.io.*;
import java.nio.file.*;
import java.util.Arrays;

public final class AudioExportTest {
    interface Check { void run() throws Exception; }
    static void reject(String expected, Check check) throws Exception {
        try { check.run(); throw new AssertionError("Deveria rejeitar "+expected); }
        catch (IOException e) { if (!e.getMessage().contains(expected)) throw e; }
    }
    public static void main(String[] args) throws Exception {
        File source=WavCheckTest.wav(1,900);
        byte[] original=Files.readAllBytes(source.toPath());
        ByteArrayOutputStream saved=new ByteArrayOutputStream();
        long count=AudioExport.writeVerified(source,()->saved,()->new ByteArrayInputStream(saved.toByteArray()));
        if (count!=original.length || !Arrays.equals(original,saved.toByteArray())) throw new AssertionError("Cópia incorreta");
        reject("vazio",()->AudioExport.writeVerified(source,()->new ByteArrayOutputStream(),()->new ByteArrayInputStream(new byte[0])));
        reject("incompleto",()->AudioExport.verify(source,()->new ByteArrayInputStream(Arrays.copyOf(original,original.length-1))));
        byte[] corrupted=original.clone();corrupted[80]^=1;
        reject("difere",()->AudioExport.verify(source,()->new ByteArrayInputStream(corrupted)));
        reject("tamanho",()->AudioExport.verify(source,()->new ByteArrayInputStream(Arrays.copyOf(original,original.length+1))));
        reject("reler",()->AudioExport.verify(source,()->null));
        reject("escrever",()->AudioExport.writeVerified(source,()->null,()->new ByteArrayInputStream(original)));
        reject("falha ao fechar",()->AudioExport.writeVerified(source,()->new ByteArrayOutputStream(){
            @Override public void close() throws IOException {throw new IOException("falha ao fechar");}
        },()->new ByteArrayInputStream(original)));
        System.out.println("OK: 8 verificações da exportação, incluindo arquivo vazio, truncado, corrompido e falha de fechamento.");
    }
}
