package br.com.radarofertas.voz;
import java.util.List;

public final class VozPreferences {
    private VozPreferences(){}
    public static int preferredIndex(List<String> identifiers){
        int preferred=identifiers.indexOf("pt-br-x-afs-local");
        return preferred>=0?preferred:0;
    }
    public static String fileName(boolean preview,long timestamp){
        return (preview?"radar-PREVIA-nao-publicar-":"radar-voz-")+timestamp+".wav";
    }
}
