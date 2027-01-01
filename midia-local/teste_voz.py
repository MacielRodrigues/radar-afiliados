import json
import tempfile
import unittest
from pathlib import Path
import time
import wave
import math
import struct
from unittest.mock import patch
from radar_voz import gerar, ler_pedido, preparar_wav

def wav_teste(path, seconds=2):
    with wave.open(str(path), "wb") as w:
        w.setparams((1,2,16000,0,"NONE","not compressed"))
        w.writeframes(b"".join(struct.pack("<h",int(29000*math.sin(2*math.pi*300*i/16000))) for i in range(int(seconds*16000))))

class VozTeste(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.root=Path(self.tmp.name)
        self.p=self.root/"pedido.json"
        self.p.write_text(json.dumps({"schema":"radar-voz-1","previa":True,"validade":int(time.time()*1000)+60000,"roteiro":"Publicidade. Confira a oferta. Podemos receber comissão."}))
    def tearDown(self):
        self.tmp.cleanup()
    def test_rejeita_vencido_e_licenca_ausente(self):
        with self.assertRaisesRegex(ValueError,"licença"):
            gerar(self.p,"modelo.onnx",self.root/"out.wav")
        p=json.loads(self.p.read_text());p["validade"]=0;self.p.write_text(json.dumps(p))
        with self.assertRaisesRegex(ValueError,"vencida"):
            ler_pedido(self.p)
    def test_wav_real_e_limite(self):
        orig=self.root/"raw.wav";out=self.root/"out.wav"
        wav_teste(orig, 11.8)
        self.assertLessEqual(preparar_wav(orig,out),11.5)
        with wave.open(str(out)) as w:
            self.assertEqual((w.getframerate(), w.getnchannels(),w.getsampwidth()),(24000,1,2))
        wav_teste(orig,13)
        with self.assertRaisesRegex(ValueError,"longa"):
            preparar_wav(orig,self.root/"long.wav")
    def test_fluxo_sintese_simulada_sem_sobrescrever(self):
        out=self.root/"out.wav"
        def synth(text, model, dest, rhythm):
            self.assertIn("comissão",text);self.assertEqual(rhythm,"calmo")
            wav_teste(dest);return "Crédito fictício"
        with patch("radar_voz.sintetizar",side_effect=synth):
            r=gerar(self.p,"modelo.onnx",out,ritmo="calmo",licenca_confirmada=True)
        self.assertTrue(out.is_file());self.assertTrue(r["previa"]);self.assertEqual(r["credito"],"Crédito fictício")
        with self.assertRaisesRegex(ValueError,"novo"):
            gerar(self.p,"modelo.onnx",out,licenca_confirmada=True)

if __name__=="__main__":
    unittest.main()
