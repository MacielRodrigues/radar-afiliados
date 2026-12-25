const VERSION = "1.1.0";
const CHAT_ID = "-1005761750533";

async function testarTelegram(env) {
  if (!env.TELEGRAM_BOT_TOKEN) {
    throw new Error("Token do Telegram ausente");
  }

  const resposta = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getChatMember`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        chat_id: CHAT_ID,
        user_id: Number(env.TELEGRAM_BOT_TOKEN.split(":")[0])
      })
    }
  );

  const dados = await resposta.json();

  return resposta.ok &&
    dados.ok === true &&
    dados.result.status === "administrator" &&
    dados.result.can_post_messages === true;
}

async function executarRadar(env) {
  let telegram = false;

  try {
    telegram = await testarTelegram(env);
  } catch {
    console.log("Falha na verificacao do Telegram");
  }

  const resultado = {
    robo: "Radar Afiliados",
    versao: VERSION,
    status: telegram ? "teste_aprovado" : "teste_reprovado",
    horario: new Date().toISOString(),
    telegram,
    divulgacoes: 0,
    vendas: 0,
    modo: "teste"
  };

  console.log(JSON.stringify(resultado));
  return resultado;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/status") {
      return Response.json({
        robo: "Radar Afiliados",
        versao: VERSION,
        servidor: "online",
        modo: "teste",
        divulgacaoAutomatica: false
      });
    }

    if (url.pathname === "/api/teste-telegram") {
      return Response.json(await executarRadar(env));
    }

    return env.ASSETS.fetch(request);
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(executarRadar(env));
  }
};
