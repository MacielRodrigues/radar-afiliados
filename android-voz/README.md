# Radar Voz (Android) — 0.1-teste

Aplicativo auxiliar para o estúdio v1.4.17. O motor de leitura do Android gera
um WAV em cache privado e, depois de ouvirmos e confirmarmos, o operador pode
salvar via seletor de documentos. Não é necessário integrar um servidor nem
usar conta, cartão ou token. O manifesto não solicita permissões de rede,
microfone ou armazenamento amplo. A voz escolhida é pt-BR, instalada e declara
não exigir rede; o motor do sistema é outro aplicativo, portanto teste em
modo avião após instalar a voz. A licença e a naturalidade dependem do motor
e da voz instalados; confirme os termos comerciais antes de anúncios reais.

## Teste no aparelho (Android 8.0+)

1. Instale o APK de teste de origem autorizada. Ele está assinado com chave de
   teste local, não chave definitiva de distribuição.
2. Abra e toque em 'Usar roteiro fictício para testar'. Se não houver voz
   offline brasileira, instale os dados de voz nas configurações do Android.
3. Selecione a voz, confirme a autorização de uso, gere WAV, escute e salve.
   Experimente o modo avião; não publique o material fictício.
4. Quando disponível no ambiente aprovado, o estúdio exporta 'Baixar roteiro
   para voz neural offline'. Importe o JSON neste aplicativo e use o WAV
   retornado no seletor de áudio autorizado do estúdio.

## Segurança e validação

- O arquivo JSON aceita somente o esquema radar-voz-1 (quatro campos), até
  16 KB, texto comercial identificado e validade futura.
- Seleção explícita de voz e ritmo; sem fallback remoto; retorno assíncrono
  aguardado, prazo máximo 45 s. Nenhuma postagem, agendamento ou credencial.
- WAV PCM16 mono/estéreo, 8–96 kHz, 0,25–11,5 s, até 12 MB, não silencioso.
  Arquivo longo recusado, não cortado; tente ritmo dinâmico.
- A saída de teste conserva a marca PRÉVIA no nome; o vídeo gerado pelo estúdio
  conserva a marca visual existente quando em prévia. O app não implanta o
  estúdio. WAV/roteiros temporários ficam fora do repositório.
- Teste JVM independente: WavCheckTest validou arquivo válido e recusa de
  longo, curto, silêncio e truncamento. Código Java compilado com ECJ 3.38.0,
  SDK 35, Build Tools 35.0.0; APK alinhado e assinatura v2/v3 verificada.
  Não houve execução em Android físico nem avaliação auditiva da voz.
- Para compilar, configure ANDROID_JAR, BUILD_TOOLS, ECJ_JAR, RADAR_KEYSTORE e
  RADAR_KEYSTORE_PASS e execute build.sh. Não compartilhe a chave privada.
  Se a assinatura mudar em outra versão de teste, reinstale o app.

## 0.2-teste — salvamento solicitado pelo operador

O operador confirmou no Android físico a síntese e reprodução da voz
pt-br-x-afs-local, ritmo Natural, 7,42 s; relatou que o seletor de salvamento
não abria. Nesta candidata, a voz preferida é selecionada por padrão quando
disponível, mantendo as outras opções e fallback local. Android 10+ usa
MediaStore.Downloads para gravar diretamente em Downloads/Radar Voz, sem
permissão ampla, com nome único e confirmação; entradas pendentes são
removidas em falha. Android 8/9 mantém o seletor do sistema com feedback de erro.
O WAV é reverificado e a validade conferida antes de concluir. O teste
JVM de preferência/nome (5 verificações) passou; APK v2 compilado e assinado
com a mesma chave de teste da versão anterior. O novo salvamento depende de
confirmação no aparelho real. Nenhuma oferta ou configuração do robô foi alterada.

## 0.3-teste — integridade do WAV salvo (01/01/2027)

Candidata baseada no Android 0.2 já usado pelo operador. Mantém a voz local
preferida, a síntese automática a partir do roteiro do estúdio, os ritmos e
a revisão antes de salvar. Nenhum envio, integração paga ou deploy.

- Android 10+: grava em Downloads/Radar Voz, fecha o arquivo, relê e compara
  cada byte com o WAV validado no cache antes de liberar a entrada pendente;
  verifica novamente após a liberação. Se falhar, tenta excluir a entrada.
- Android 8/9: grava pelo seletor e relê o arquivo antes de confirmar. Se
  falhar, não use a saída; o provedor pode ter deixado um arquivo incompleto.
- Só mostra "WAV salvo e verificado" quando o conteúdo confere; exibe bytes.
  O estúdio diferencia arquivo de 0 bytes, arquivo incompleto e erro de codec.
- Abra o JSON no Radar Voz, gere e ouça, salve; selecione exatamente o WAV em
  Downloads/Radar Voz no estúdio. O navegador continua sem exportar Web Speech.
- Teste Java isolado (AudioExportTest): oito verificações passaram, incluindo
  gravação íntegra, saída vazia, truncamento, corrupção, bytes extras, leitura
  ou escrita indisponível e falha ao fechar. Testes Node do estúdio: 15 passaram
  (10 de regressão, 3 de importação e 2 de pedido/sincronização).

Limites: o arquivo que falhou no celular não foi fornecido para inspeção; a
causa exata ainda não está confirmada. Não houve compilação APK, pois o
ambiente não dispõe de SDK/Build Tools Android nem da chave de assinatura
original; não houve teste do MediaStore nem síntese no dispositivo real.
A naturalidade e a licença comercial da voz instalada ainda dependem do
teste e da verificação no dispositivo. O fluxo entre aplicativo e navegador
é manual, sem publicação automática. Não promover sem autorização.
