package br.com.radarofertas.voz;
import java.util.Arrays;

public final class VozPreferencesTest {
    public static void main(String[] args){
        if(VozPreferences.preferredIndex(Arrays.asList("pt-BR-language","pt-br-x-afs-local","pt-br-x-pte-local"))!=1)throw new AssertionError("Preferência não escolhida.");
        if(VozPreferences.preferredIndex(Arrays.asList("outra-voz"))!=0)throw new AssertionError("Fallback incorreto.");
        if(!VozPreferences.fileName(true,123).equals("radar-PREVIA-nao-publicar-123.wav"))throw new AssertionError("Marca de prévia perdida.");
        if(!VozPreferences.fileName(false,123).equals("radar-voz-123.wav"))throw new AssertionError("Nome incorreto.");
        if(VozPreferences.fileName(true,123).equals(VozPreferences.fileName(true,124)))throw new AssertionError("Nome repetido.");
        System.out.println("OK: 5 verificações de preferência e nomes de arquivos.");
    }
}
