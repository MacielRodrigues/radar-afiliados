# Radar — exportação de vídeo no computador

O painel Radar Divulgação exporta um kit JSON de cada oferta publicada válida, com três quadros verticais, legenda e roteiro. O kit não contém chaves administrativas, tokens ou dados de clientes. A geração local usa a instalação do operador; não é um serviço em nuvem. Não publica nem agenda nada.

## Preparação opcional (um computador com Python, FFmpeg e FFprobe)

- Instale o FFmpeg a partir de fonte oficial: https://ffmpeg.org/download.html
- A documentação oficial do Piper descreve a instalação e síntese local: https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/CLI.md
- Com o Python e o ambiente virtual apropriados, a instalação opcional do Piper é `python -m pip install piper-tts`. A ferramenta atual usa o módulo `piper_tts`. Nenhuma instalação é feita pelo exportador.
- Selecione uma voz pt-BR cuja licença autorize o uso pretendido. Por exemplo, o repositório do modelo Edresson low informa licença MIT para o repositório e CC BY 4.0 para os dados de treinamento: https://huggingface.co/rhasspy/piper-voices/blob/main/pt/pt_BR/edresson/low/MODEL_CARD. O modelo tem cerca de 63 MB. Revise o cartão da voz e os termos aplicáveis antes de anúncios comerciais; atribua TTS-Portuguese-Corpus (Edresson), CC BY 4.0: https://github.com/Edresson/TTS-Portuguese-Corpus. O exportador acrescenta um crédito para esse modelo específico; inclua o crédito na descrição ao publicar. Outros modelos exigem revisão própria. Não redistribuímos o motor ou os pesos.
- O download inicial é opcional, executado apenas pelo operador: `python -m piper_tts.download_voices pt_BR-edresson-low`. O arquivo ONNX e o respectivo JSON devem permanecer juntos. Nenhum modelo foi baixado ou executado nesta prévia. O Piper é distribuído sob GPLv3; não está incluído no código deste repositório.

## Gerar o MP4 de 12 segundos

1. Selecione uma oferta no Radar Divulgação e clique em **Baixar kit para voz offline**.
2. Em um computador com as dependências acima e o modelo já disponível, execute:

```sh
python midia-local/radar_midia.py radar-kit-42.json --modelo pt_BR-edresson-low.onnx --saida radar-42.mp4
```

O roteiro do kit é encaminhado ao Piper local para gerar WAV e o FFmpeg cria MP4 vertical 720×1280 com H.264/AAC. Se já tiver um WAV PCM de 16 bits autorizado, não precisa instalar Piper:

```sh
python midia-local/radar_midia.py radar-kit-42.json --audio voz.wav --saida radar-42.mp4
```

O exportador não sobrescreve arquivos existentes, não aceita kits vencidos, não permite áudio silencioso e limita a duração. A saída é verificada por FFprobe; três quadros usam aproximadamente quatro segundos cada. A voz acima de 11,5 s pode ser acelerada moderadamente (até 1,25×); acima disso a exportação é recusada, sem cortar palavras. Revise o vídeo e a legenda antes de publicação. Prévia não deve ser publicada.

## Testes

`python -m unittest discover -s midia-local -p 'teste_*.py' -v`

O teste de integração cria MP4 real via FFmpeg, valida duração, resolução, três mudanças de quadro e sinal AAC decodificado. Usa áudio técnico fictício (não fala). O teste da chamada Piper é simulado; o modelo e o motor de TTS não estavam disponíveis neste ambiente. Não foi possível rodar o painel atualizado em um navegador real: a prévia online está desatualizada e o ambiente local não dispõe do executável de navegador.

## WAV separado para o estúdio v1.4.16 (candidata)
No botão **Baixar roteiro para voz neural offline**, o painel exporta apenas texto,
validade e indicação de prévia. O WAV retornado entra no seletor de áudio local
existente. Requer computador compatível com Piper (versão com módulo piper_tts)
e FFmpeg, voz pt-BR instalada e licença comercial revisada. Não funciona
diretamente no navegador Android; não inclui modelo ou instalador.

```sh
python midia-local/radar_voz.py radar-oferta-exemplo-voz.json --modelo pt_BR-edresson-low.onnx --saida voz.wav --ritmo natural --licenca-confirmada
```

Ritmos: calmo, natural, dinamico. O processo preserva as palavras, rejeita
áudio longo em vez de cortar, limita pico e prepara WAV mono 24 kHz de até 11,5 s.
A naturalidade depende da voz; não foi validada com modelo real nesta candidata.
Não abra nem publique materiais de prévia. O crédito retornado deve ser incluído
na publicação quando exigido pela licença. O exportador de MP4 anterior permanece intacto.
