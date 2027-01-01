"""Exportador offline do Radar Afiliados: kit + modelo Piper local ou WAV autorizado."""
import argparse
import base64
import binascii
import json
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import wave

LIMITE = 12 * 1024 * 1024
PNG = b"\x89PNG\r\n\x1a\n"
CREDITO = "Voz Edresson: TTS-Portuguese-Corpus (Edresson), CC BY 4.0; https://github.com/Edresson/TTS-Portuguese-Corpus"

def carregar_kit(caminho):
    caminho = Path(caminho)
    if caminho.stat().st_size > LIMITE:
        raise ValueError("Kit acima de 12 MB.")
    kit = json.loads(caminho.read_text(encoding="utf-8"))
    if not isinstance(kit, dict) or kit.get("schema") != 1 or not isinstance(kit.get("previa"), bool):
        raise ValueError("Formato de kit inválido.")
    if type(kit.get("id")) is not int or not 0 < kit["id"] < 10**15:
        raise ValueError("ID inválido.")
    if type(kit.get("validade")) is not int or kit["validade"] <= time.time_ns() // 1_000_000:
        raise ValueError("Oferta vencida. Gere um novo kit.")
    roteiro = kit.get("roteiro")
    if not isinstance(roteiro, str) or not 8 <= len(roteiro) <= 240 or any(ord(c) < 32 for c in roteiro):
        raise ValueError("Roteiro inválido.")
    if "publicidade" not in roteiro.casefold() or "comissão" not in roteiro.casefold():
        raise ValueError("Mantenha a identificação de publicidade.")
    quadros = kit.get("quadros")
    if not isinstance(quadros, list) or len(quadros) != 3:
        raise ValueError("São necessários três quadros.")
    dados = []
    for quadro in quadros:
        try:
            png = base64.b64decode(quadro, validate=True)
        except (TypeError, ValueError, binascii.Error) as exc:
            raise ValueError("Quadro inválido.") from exc
        if len(png) < 33 or len(png) > 3 * 1024 * 1024 or not png.startswith(PNG) or png[12:16] != b"IHDR":
            raise ValueError("O kit deve conter três imagens PNG pequenas.")
        if struct.unpack(">II", png[16:24]) != (720, 1280):
            raise ValueError("Quadro fora da dimensão 720×1280.")
        dados.append(png)
    return kit, dados

def executar(args, timeout=120):
    try:
        return subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, check=True, timeout=timeout)
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("Processamento local excedeu o tempo limite.") from exc
    except subprocess.CalledProcessError as exc:
        raise RuntimeError("Falha na ferramenta local: " + Path(args[0]).name) from exc

def gerar_voz(roteiro, modelo, saida):
    modelo = Path(modelo).resolve()
    config = Path(str(modelo) + ".json")
    if modelo.suffix.lower() != ".onnx" or not modelo.is_file() or not config.is_file():
        raise ValueError("Informe um modelo Piper ONNX local com o JSON correspondente.")
    if config.stat().st_size > 1024 * 1024:
        raise ValueError("Configuração do modelo inválida.")
    cfg = json.loads(config.read_text(encoding="utf-8"))
    if str(cfg.get("espeak", {}).get("voice", "")).replace("_", "-").lower() != "pt-br":
        raise ValueError("Escolha uma voz Piper pt-BR.")
    # Sem download automático, sem servidor e sem shell.
    executar([sys.executable, "-m", "piper_tts", "-m", str(modelo), "-f", str(saida), "--", roteiro])
    if not saida.is_file():
        raise RuntimeError("Piper não criou o arquivo de voz.")
    return CREDITO if modelo.name == "pt_BR-edresson-low.onnx" else None

def medir_wav(caminho):
    caminho = Path(caminho)
    if caminho.stat().st_size > LIMITE:
        raise ValueError("Áudio acima de 12 MB.")
    try:
        with wave.open(str(caminho), "rb") as wav:
            canais, taxa, frames, largura = wav.getnchannels(), wav.getframerate(), wav.getnframes(), wav.getsampwidth()
            if canais not in (1, 2) or not 8000 <= taxa <= 96000 or largura != 2:
                raise ValueError("Use WAV PCM de 16 bits, mono ou estéreo.")
            duracao = frames / taxa
            if not 0.25 <= duracao <= 14.375:
                raise ValueError("Narração fora da duração permitida. Use um roteiro mais curto.")
            raw = wav.readframes(frames)
            if len(raw) != frames * canais * largura:
                raise ValueError("Arquivo de áudio incompleto.")
            pico = max((abs(x[0]) for x in struct.iter_unpack("<h", raw)), default=0)
            if pico < 32:
                raise ValueError("Áudio silencioso.")
            return duracao, pico
    except (wave.Error, EOFError) as exc:
        raise ValueError("O áudio deve ser WAV PCM válido.") from exc

def exportar(kit_path, destino, *, modelo=None, audio=None):
    if bool(modelo) == bool(audio):
        raise ValueError("Escolha um modelo Piper OU um WAV autorizado.")
    kit, quadros = carregar_kit(kit_path)
    ffmpeg, ffprobe = shutil.which("ffmpeg"), shutil.which("ffprobe")
    if not ffmpeg or not ffprobe:
        raise RuntimeError("Instale FFmpeg e FFprobe localmente.")
    destino = Path(destino).resolve()
    if destino.suffix.lower() != ".mp4" or destino.exists() or not destino.parent.is_dir():
        raise ValueError("Escolha um MP4 novo em uma pasta existente.")
    with tempfile.TemporaryDirectory(prefix="radar-midia-", dir=destino.parent) as temp:
        pasta = Path(temp)
        credito = None
        if modelo:
            voz = pasta / "voz.wav"
            credito = gerar_voz(kit["roteiro"], modelo, voz)
        else:
            voz = Path(audio).resolve()
        duracao, pico = medir_wav(voz)
        aceleracao = max(1., duracao / 11.5)
        ganho = min(1., 27852 / pico)
        slides = []
        for i, quadro in enumerate(quadros):
            slide = pasta / f"quadro-{i}.png"
            slide.write_bytes(quadro)
            slides += ["-loop", "1", "-framerate", "24", "-t", "4", "-i", str(slide)]
        out = pasta / "saida.mp4"
        args = [ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-filter_complex_threads", "1", *slides, "-i", str(voz),
                "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]",
                "-map", "[v]", "-map", "3:a:0", "-af", f"atempo={aceleracao:.6f},volume={ganho:.6f},apad=whole_dur=12",
                "-t", "12", "-r", "24", "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", "-metadata", "comment="+(credito or "Radar Afiliados — áudio autorizado local")]
        if kit["previa"]:
            args += ["-metadata", "title=PRÉVIA — NÃO PUBLICAR"]
        executar(args + [str(out)])
        probe = json.loads(executar([ffprobe, "-v", "error", "-show_streams", "-show_format", "-of", "json", str(out)]).stdout)
        video = [s for s in probe["streams"] if s["codec_type"] == "video"]
        voz_info = [s for s in probe["streams"] if s["codec_type"] == "audio"]
        tempo = float(probe["format"]["duration"])
        if len(video)!=1 or len(voz_info)!=1 or (video[0]["width"], video[0]["height"])!=(720,1280) or not 11.9 <= tempo <= 12.2:
            raise RuntimeError("A exportação não passou na verificação de mídia.")
        if kit["validade"] <= time.time_ns() // 1_000_000:
            raise ValueError("Oferta venceu durante a exportação. Gere um novo kit.")
        # Modo exclusivo: não sobrescreve um destino criado enquanto o vídeo era gerado.
        try:
            with destino.open("xb") as arquivo, out.open("rb") as origem:
                shutil.copyfileobj(origem, arquivo)
        except FileExistsError:
            raise ValueError("O arquivo de destino já existe.")
        return {"arquivo": str(destino), "segundos": tempo, "video": "720x1280", "audio": voz_info[0]["codec_name"], "credito": credito, "previa": kit["previa"]}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kit", type=Path)
    grupo = parser.add_mutually_exclusive_group(required=True)
    grupo.add_argument("--modelo", type=Path, help="Modelo Piper pt-BR instalado localmente")
    grupo.add_argument("--audio", type=Path, help="WAV PCM autorizado local")
    parser.add_argument("--saida", required=True, type=Path)
    args = parser.parse_args()
    try:
        resultado = exportar(args.kit, args.saida, modelo=args.modelo, audio=args.audio)
        print(json.dumps(resultado, ensure_ascii=False, indent=2))
        if resultado["credito"]:
            print("Inclua o crédito da voz também na descrição publicada.")
    except (ValueError, OSError, RuntimeError, KeyError, TypeError) as exc:
        parser.exit(1, f"Erro: {exc}\n")

if __name__ == "__main__":
    main()
