"""Gera WAV pt-BR local para o estúdio Radar. Não usa rede nem publica."""
import argparse
import json
import math
from pathlib import Path
import shutil
import tempfile
import time
import wave
from radar_midia import CREDITO, executar, medir_wav

RITMOS = {"calmo": 1.05, "natural": 1.0, "dinamico": 0.95}

def ler_pedido(path):
    path = Path(path)
    if path.stat().st_size > 16384:
        raise ValueError("Pedido de voz muito grande.")
    p = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(p, dict) or p.get("schema") != "radar-voz-1" or type(p.get("previa")) is not bool:
        raise ValueError("Pedido de voz inválido.")
    if type(p.get("validade")) is not int or p["validade"] <= time.time_ns() // 1_000_000:
        raise ValueError("Oferta vencida. Exporte novamente.")
    roteiro = p.get("roteiro")
    if not isinstance(roteiro, str) or not 8 <= len(roteiro) <= 240 or any(ord(c) < 32 for c in roteiro):
        raise ValueError("Roteiro inválido.")
    if "[[" in roteiro or "publicidade" not in roteiro.casefold() or "comissão" not in roteiro.casefold():
        raise ValueError("Roteiro deve identificar publicidade e comissão.")
    return p

def sintetizar(roteiro, modelo, destino, ritmo):
    modelo = Path(modelo).resolve()
    config = Path(str(modelo) + ".json")
    if modelo.suffix.lower() != ".onnx" or not modelo.is_file() or not config.is_file():
        raise ValueError("Modelo ONNX local e JSON correspondente necessários.")
    if config.stat().st_size > 1024 * 1024:
        raise ValueError("Configuração do modelo inválida.")
    cfg = json.loads(config.read_text(encoding="utf-8"))
    if str(cfg.get("espeak", {}).get("voice", "")).replace("_", "-").lower() != "pt-br":
        raise ValueError("Use uma voz neural pt-BR.")
    # Piper oficial, instalado previamente; não baixa pesos automaticamente.
    try:
        from piper_tts import PiperVoice, SynthesisConfig
    except ImportError as exc:
        raise RuntimeError("Piper local indisponível. Instale previamente o motor e a voz.") from exc
    voz = PiperVoice.load(str(modelo))
    with wave.open(str(destino), "wb") as wav:
        voz.synthesize_wav(roteiro, wav, syn_config=SynthesisConfig(length_scale=RITMOS[ritmo]))
    return CREDITO if modelo.name == "pt_BR-edresson-low.onnx" else None

def preparar_wav(origem, destino):
    dur, pico = medir_wav(origem)
    # Limita a correção de tempo a 10%, sem cortar sílabas; prefere encurtar roteiro.
    velocidade = max(1., dur / 11.4)
    if velocidade > 1.10:
        raise ValueError("Narração longa demais. Escolha ritmo dinâmico ou roteiro mais curto; nenhuma palavra foi cortada.")
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("FFmpeg local necessário.")
    ganho = min(1., 27852 / pico)
    executar([ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-i", str(origem),
              "-af", f"atempo={velocidade:.6f},volume={ganho:.6f}", "-ac", "1", "-ar", "24000",
              "-c:a", "pcm_s16le", str(destino)])
    tempo, _ = medir_wav(destino)
    if tempo > 11.5:
        raise ValueError("Áudio final excede 11,5 segundos.")
    return tempo

def gerar(pedido, modelo, saida, *, ritmo="natural", licenca_confirmada=False):
    if not licenca_confirmada:
        raise ValueError("Confirme a licença comercial da voz antes de gerar.")
    if ritmo not in RITMOS:
        raise ValueError("Ritmo inválido.")
    p = ler_pedido(pedido)
    saida = Path(saida).resolve()
    if saida.suffix.lower() != ".wav" or saida.exists() or not saida.parent.is_dir():
        raise ValueError("Escolha um WAV novo em pasta existente.")
    with tempfile.TemporaryDirectory(prefix="radar-voz-", dir=saida.parent) as tmp:
        bruto, pronto = Path(tmp)/"voz.wav", Path(tmp)/"pronto.wav"
        credito = sintetizar(p["roteiro"], modelo, bruto, ritmo)
        tempo = preparar_wav(bruto, pronto)
        ler_pedido(pedido)  # rejeita pedido vencido durante renderização
        with saida.open("xb") as arquivo, pronto.open("rb") as origem:
            shutil.copyfileobj(origem, arquivo)
    return {"arquivo": str(saida), "segundos": round(tempo, 3), "previa": p["previa"], "credito": credito}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pedido", type=Path)
    parser.add_argument("--modelo", type=Path, required=True)
    parser.add_argument("--saida", type=Path, required=True)
    parser.add_argument("--ritmo", choices=RITMOS, default="natural")
    parser.add_argument("--licenca-confirmada", action="store_true")
    a = parser.parse_args()
    try:
        print(json.dumps(gerar(a.pedido, a.modelo, a.saida, ritmo=a.ritmo, licenca_confirmada=a.licenca_confirmada), ensure_ascii=False))
    except (ValueError, OSError, RuntimeError, TypeError) as exc:
        parser.exit(1, f"Erro: {exc}\n")
if __name__ == "__main__":
    main()
