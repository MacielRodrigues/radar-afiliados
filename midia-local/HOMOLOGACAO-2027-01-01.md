# Homologação de locução — 01/01/2027

Base técnica: 3e21dc90bc1c03ec129dbf2b571ca63343f64d5f (candidata isolada). Nenhuma implantação, credencial real, publicação de oferta ou chamada a marketplace. Nenhum áudio pessoal ou arquivo de mídia foi versionado.

| Verificação | Resultado |
|---|---|
| Instalação isolada de Piper 1.9.3 | OK; interface PiperVoice.synthesize_wav e SynthesisConfig compatíveis com código |
| Download oficial do modelo pt_BR-edresson-low | Bloqueado por HTTP 404 neste ambiente; sem arquivo ONNX; síntese neural real não executada |
| Chromium desktop real (158, layout móvel 390×844, rede interceptada) | OK: pedido JSON baixado, marca de prévia e apenas campos esperados; PNGs 1080×1080 e 1080×1920 |
| Vídeo real no navegador | OK: silencioso com 720×1280; com amostra de fala previamente autorizada, faixa VP8/Opus decodificada e pico de 13507 PCM; reproduzível sob CSP; mídia descartada na troca de oferta/credencial; sem erros de página nem pedidos externos |
| WAV de fala previamente disponível processado por FFmpeg | OK: 7,716 s, entrada de áudio real, não gerada pelo Piper neste teste |
| Exportador MP4 offline existente | OK: 12,000 s, 720×1280, H.264/AAC, dados fictícios e marca de prévia |
| Android físico / síntese local | Não testado. Sem dispositivo conectado. Emulação de viewport não é Android. |

A ausência do modelo impede concluir a avaliação de naturalidade. Os testes de vídeo não demonstram síntese automática de uma narração nova. O navegador não exporta a voz Web Speech; uma opção futura para Android é uma aplicação auxiliar com TextToSpeech.synthesizeToFile, selecionando voz pt-BR que não dependa de rede e aguardando o callback de conclusão. Termos de uso comercial e qualidade da voz escolhida precisam ser confirmados. Referências oficiais: https://developer.android.com/reference/android/speech/tts/TextToSpeech e https://developer.android.com/reference/android/speech/tts/Voice.

Próximo passo: executar síntese neural real com modelo autorizado e testar no Android físico. Não repetir os testes de exportação concluídos, salvo alterações relevantes. Não promover a candidata sem autorização.
