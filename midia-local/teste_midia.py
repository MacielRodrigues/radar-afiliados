import base64
import json
import shutil
import struct
import tempfile
import time
import unittest
import wave
import zlib
from pathlib import Path
from unittest.mock import patch

import radar_midia as radar

def png(cor):
    def chunk(tipo, data):
        return struct.pack(">I", len(data)) + tipo + data + struct.pack(">I",zlib.crc32(tipo+data)&0xffffffff)
    data = (b"\0" + bytes(cor)*720)*1280
    return radar.PNG + chunk(b"IHDR", struct.pack(">IIBBBBB",720,1280,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(data))+chunk(b"IEND",b"")

def wav(path, segundos=8, amplitude=500):
    # Sinal técnico não musical, exclusivamente para validar a existência da faixa.
    with wave.open(str(path),"wb") as w:
        w.setparams((1,2,16000,0,"NONE","not compressed"))
        frames = int(16000*segundos)
        w.writeframes(b"".join(struct.pack("<h",amplitude if i%80<40 else -amplitude) for i in range(frames)))

class TesteMidia(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.p=Path(self.tmp.name)
        self.kit=self.p/"kit.json"
        self.dados={"schema":1,"id":42,"validade":int(time.time()*1000)+3600000,"previa":True,
                    "roteiro":"Publicidade. Produto fictício. Podemos receber comissão.","quadros":[base64.b64encode(png(c)).decode() for c in [(20,55,40),(30,80,60),(40,90,70)]]}
        self.kit.write_text(json.dumps(self.dados),encoding="utf-8")
        self.audio=self.p/"teste.wav";wav(self.audio)
    def tearDown(self):
        self.tmp.cleanup()
    def test_kit_e_expiracao(self):
        kit,quadros=radar.carregar_kit(self.kit);self.assertEqual(len(quadros),3);self.assertTrue(kit["previa"])
        self.dados["validade"]=0
        self.kit.write_text(json.dumps(self.dados))
        with self.assertRaisesRegex(ValueError,"vencida"):radar.carregar_kit(self.kit)
    def test_wav_invalido(self):
        self.assertEqual(radar.medir_wav(self.audio),(8,500))
        wav(self.audio,segundos=1,amplitude=0)
        with self.assertRaisesRegex(ValueError,"silencioso"):radar.medir_wav(self.audio)
    def test_piper_contrato_local_sem_download(self):
        modelo=self.p/"voz.onnx";modelo.write_bytes(b"modelo ficticio")
        Path(str(modelo)+".json").write_text('{"espeak":{"voice":"pt-br"}}')
        saida=self.p/"sintese.wav"
        def simular(args,timeout=120):
            self.assertIn("piper_tts",args);self.assertIn(str(modelo),args)
            self.assertNotIn("download_voices",args);self.assertEqual(args[-1],self.dados["roteiro"])
            wav(saida)
        with patch.object(radar,"executar",side_effect=simular):
            radar.gerar_voz(self.dados["roteiro"],modelo,saida)
        self.assertTrue(saida.exists())
    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"),"FFmpeg não instalado")
    def test_mp4_real_3_quadros_audio_e_sem_sobrescrever(self):
        out=self.p/"teste.mp4"
        result=radar.exportar(self.kit,out,audio=self.audio)
        self.assertTrue(out.is_file());self.assertGreater(out.stat().st_size,5000)
        self.assertEqual(result["video"],"720x1280");self.assertEqual(result["audio"],"aac")
        self.assertAlmostEqual(result["segundos"],12,places=1)
        self.assertTrue(result["previa"])
        for segundo,esperado in [(1,(20,55,40)),(5,(30,80,60)),(9,(40,90,70))]:
            rgb=radar.executar([shutil.which("ffmpeg"),"-v","error","-ss",str(segundo),"-i",str(out),"-frames:v","1","-vf","scale=1:1","-f","rawvideo","-pix_fmt","rgb24","-"]).stdout
            self.assertEqual(len(rgb),3)
            self.assertTrue(all(abs(a-b)<8 for a,b in zip(rgb,esperado)),(segundo,rgb))
        pcm=radar.executar([shutil.which("ffmpeg"),"-v","error","-i",str(out),"-map","0:a:0","-f","s16le","-ac","1","-ar","16000","-"]).stdout
        self.assertGreater(max(abs(x[0]) for x in struct.iter_unpack("<h",pcm)),100)
        print("MP4 real:",result["video"],result["audio"],result["segundos"],"s;",out.stat().st_size,"bytes; três quadros e sinal de áudio verificados.")
        with self.assertRaisesRegex(ValueError,"novo"):radar.exportar(self.kit,out,audio=self.audio)
if __name__=="__main__":
    unittest.main()
