package br.com.radarofertas.voz;
import java.io.*;
import java.nio.*;
import java.nio.file.*;

public final class WavCheckTest {
    static File wav(double duration,int peak) throws Exception{
        int n=(int)(16000*duration);
        ByteBuffer b=ByteBuffer.allocate(44+2*n).order(ByteOrder.LITTLE_ENDIAN);
        b.put("RIFF".getBytes()).putInt(36+2*n).put("WAVEfmt ".getBytes()).putInt(16);
        b.putShort((short)1).putShort((short)1).putInt(16000).putInt(32000).putShort((short)2).putShort((short)16);
        b.put("data".getBytes()).putInt(2*n);
        for(int i=0;i<n;i++)b.putShort((short)(i%2==0?peak:-peak));
        File f=File.createTempFile("radar-wav-test",".wav");Files.write(f.toPath(),b.array());f.deleteOnExit();return f;
    }
    static void reject(File f) throws Exception{try{WavCheck.validate(f);throw new AssertionError("Deveria rejeitar "+f);}catch(IOException expected){}}
    public static void main(String[] args)throws Exception{
        if(Math.abs(WavCheck.validate(wav(8,1000))-8)>0.001)throw new AssertionError("Duração errada.");
        reject(wav(12,1000));reject(wav(.1,1000));reject(wav(8,0));
        File truncated=wav(1,1000);try(RandomAccessFile f=new RandomAccessFile(truncated,"rw")){f.setLength(47);}reject(truncated);
        System.out.println("OK: WAV válido; longo, curto, silencioso e truncado rejeitados.");
    }
}
