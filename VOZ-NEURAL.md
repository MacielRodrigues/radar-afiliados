# Voz neural pt-BR — homologação
- Piper TTS 1.3.0, modelo faber medium pt_BR. Modelo do repositório rhasspy/piper-voices (MIT); model card da revisão fixada indica dataset CC0.
- Revisão: 4ddc3e5fe132918785d98c0c8c7d6ca295c0034c. Arquivos em https://huggingface.co/rhasspy/piper-voices/tree/4ddc3e5fe132918785d98c0c8c7d6ca295c0034c/pt/pt_BR/faber/medium
- SHA-256 do modelo: 858555e3a064209c57088fe6bd70c4c3dc54d03eaa00c45d5ecaf43a33f95aa7. Config: 7e694de195ae3fc36dd732c445eb04fb49b649854893cb5506b978f0d50a1d6f.
- O programa gerar-voz-neural.py gera áudio para roteiros novos, sem API, com limite de duração e modelo verificado. Ex.: python gerar-voz-neural.py --modelo faber.onnx --config faber.onnx.json --texto "Publicidade. Confira esta oferta. Podemos receber comissão." --saida oferta.mp3
- Neste ambiente de teste, a página está isolada e usa somente um clipe neural previamente sintetizado de 8,1 s. O clipe genérico de 7,1 s pode ser reaproveitado para ofertas revisadas. Não há processamento neural no celular nem automação de servidor/agendamento implantada.
- O modelo (~63 MB) não é enviado ao celular; o arquivo MP3 é incorporado à página, sem serviços externos em tempo de execução. A voz robótica segue como alternativa.
- Antes de produção: confirmar qualidade no Android, verificar licença e atribuição; integrar gerador num ambiente de execução autorizado sem custos automáticos, manter publicidade/aviso de comissão e revisão da oferta. Nenhum envio ou publicação foi ativado.

## Ajuste de qualidade: 29/12/2026
Gravação Android confirmou a fala neural nas duas reproduções. O nível da gravação estava cerca de 8–10 dB acima da amostra em vários trechos, com picos AAC acima de 0 dBFS; não é possível isolar se o ganho veio do player, gravador ou aparelho. Para reduzir risco de saturação e sibilância, foi aplicado filtro passa-altas 90 Hz, redução de agudos em torno de 5,6 kHz, passa-baixas 6,5 kHz, normalização conservadora e MP3 96 kbps. A mesma fala, sem nova síntese, foi mantida. O pico decodificado da demo ficou cerca de -12 dBFS. Validar no Android.
