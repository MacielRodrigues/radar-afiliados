#!/usr/bin/env python3
"""Gera uma narração pt-BR local; não usa serviços de voz nem publica nada.
Requer Python 3, piper-tts==1.3.0, FFmpeg e o modelo faber fixado em VOZ-NEURAL.md.
"""
import argparse
import hashlib
import pathlib
import subprocess
import sys
import tempfile
import wave

PIN = "858555e3a064209c57088fe6bd70c4c3dc54d03eaa00c45d5ecaf43a33f95aa7"
PIN_CONFIG = "7e694de195ae3fc36dd732c445eb04fb49b649854893cb5506b978f0d50a1d6f"

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--modelo", type=pathlib.Path, required=True)
    p.add_argument("--config", type=pathlib.Path, required=True)
    p.add_argument("--texto", required=True)
    p.add_argument("--saida", type=pathlib.Path, required=True)
    a = p.parse_args()
    texto = a.texto.strip()
    if not texto or len(texto) > 260 or a.saida.suffix.lower() != ".mp3":
        p.error("Use um roteiro de 1 a 260 caracteres e saída .mp3.")
    for file, expected in ((a.modelo,PIN),(a.config,PIN_CONFIG)):
        if hashlib.sha256(file.read_bytes()).hexdigest()!=expected:
            raise SystemExit("Modelo/configuração não correspondem à revisão aprovada.")
    with tempfile.TemporaryDirectory() as tmp:
        wav = pathlib.Path(tmp)/"fala.wav"
        clean = pathlib.Path(tmp)/"fala-limpa.wav"
        for scale in (1.0,0.93,0.86):
            subprocess.run([sys.executable,"-m","piper","-m",str(a.modelo),"-c",str(a.config),
                            "-f",str(wav),"--length-scale",str(scale),"--sentence-silence","0.15"],
                           input=texto+"\n",text=True,check=True,timeout=120)
            with wave.open(str(wav),"rb") as src:
                params=src.getparams()
                data=src.readframes(src.getnframes())
            stride=params.nchannels*params.sampwidth
            data=data[:len(data)//stride*stride]
            duration=len(data)/stride/params.framerate
            if 0.25 <= duration <= 11.25:
                with wave.open(str(clean),"wb") as dst:
                    dst.setparams(params);dst.writeframes(data)
                subprocess.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(clean),
                                "-af","highpass=f=90,equalizer=f=5600:t=q:w=0.9:g=-5,lowpass=f=6500:p=2,loudnorm=I=-19:TP=-9:LRA=7,volume=-3dB","-ar","24000","-ac","1",
                                "-c:a","libmp3lame","-b:a","96k",str(a.saida)],check=True,timeout=30)
                print(f"Narração neural gerada: {duration:.2f} s")
                return
        raise SystemExit("Roteiro muito longo; encurte o texto. Nenhuma fala cortada.")

if __name__=="__main__":
    main()
