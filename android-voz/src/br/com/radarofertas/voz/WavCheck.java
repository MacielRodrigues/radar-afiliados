package br.com.radarofertas.voz;

import java.io.*;
import java.nio.charset.StandardCharsets;

/** Valida PCM local; não altera a fala e não corta palavras. */
public final class WavCheck {
    private static final long MAX = 12L * 1024 * 1024;
    private static long u32(RandomAccessFile f) throws IOException {
        return Integer.toUnsignedLong(Integer.reverseBytes(f.readInt()));
    }
    private static int u16(RandomAccessFile f) throws IOException {
        return Short.toUnsignedInt(Short.reverseBytes(f.readShort()));
    }
    private static String tag(RandomAccessFile f) throws IOException {
        byte[] b = new byte[4]; f.readFully(b); return new String(b, StandardCharsets.US_ASCII);
    }
    public static double validate(File file) throws IOException {
        try (RandomAccessFile f = new RandomAccessFile(file,"r")) {
            long len = f.length();
            if (len < 44 || len > MAX || !tag(f).equals("RIFF")) throw new IOException("WAV inválido ou acima de 12 MB.");
            long riffSize=u32(f);
            if (riffSize+8 > len || !tag(f).equals("WAVE")) throw new IOException("WAV incompleto.");
            long end = riffSize+8, size=0, offset=0, rate=0;
            int format=0, channels=0, bits=0, align=0;
            while (f.getFilePointer()+8<=end) {
                String name=tag(f); long n=u32(f), start=f.getFilePointer();
                if (n>end-start || start+n+(n&1)>end) throw new IOException("Bloco WAV incompleto.");
                if(name.equals("fmt ") && n>=16) {
                    format=u16(f); channels=u16(f); rate=u32(f); u32(f); align=u16(f); bits=u16(f);
                } else if(name.equals("data") && offset==0) {offset=start;size=n;}
                f.seek(start+n+(n&1));
            }
            if (format!=1 || (channels!=1&&channels!=2) || rate<8000 || rate>96000 ||
                bits!=16 || align!=channels*2 || offset==0 || size%align!=0)
                throw new IOException("O motor precisa gerar WAV PCM de 16 bits, mono ou estéreo.");
            double dur = (double)size/(rate*align);
            if (dur<0.25 || dur>11.5) throw new IOException("A narração precisa ter entre 0,25 e 11,5 s. Use um ritmo mais rápido se necessário.");
            f.seek(offset); int peak=0;
            for(long i=0;i<size/2;i++) peak=Math.max(peak,Math.abs((int)Short.reverseBytes(f.readShort())));
            if(peak<32) throw new IOException("O áudio gerado está silencioso.");
            return dur;
        }
    }
}
