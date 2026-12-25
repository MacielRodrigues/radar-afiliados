
const VERSION = "1.0.0";

async function executarRadar() {
  const resultado = {
    robo: "Radar Afiliados",
    versao: VERSION,
    status: "teste_executado",
    horario: new Date().toISOString(),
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

    return env.ASSETS.fetch(request);
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(executarRadar());
  }
};
