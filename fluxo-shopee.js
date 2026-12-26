import {statusShopee} from './shopee.js';
import {captarShopee} from './captacao.js';
import {priorizarPreviaShopee} from './selecao.js';
import {gerarLinkShopee,origemShopee} from './links-shopee.js';
const COOLDOWN=3600000;
const base={modo:'preview',publicacao:false,agendadas:0};
const habilitado=env=>statusShopee(env).estado==='pronto_para_validar' &&
  ['SHOPEE_CAPTACAO_ENABLED','SHOPEE_LINKS_ENABLED','SHOPEE_FLUXO_ENABLED'].every(k=>env[k]==='true');

export class FluxoShopee {
  constructor(sql,env){
    this.sql=sql;this.env=env;
    sql.exec("CREATE TABLE IF NOT EXISTS shopee_fluxo(id INTEGER PRIMARY KEY, iniciado INTEGER NOT NULL, estado TEXT NOT NULL, resumo TEXT)");
    sql.exec("CREATE TABLE IF NOT EXISTS shopee_previa(produto TEXT PRIMARY KEY, estado TEXT NOT NULL, atualizado INTEGER NOT NULL, link TEXT)");
  }
  status(){
    const r=this.sql.exec('SELECT iniciado,estado,resumo FROM shopee_fluxo WHERE id=1').toArray()[0];
    const totais=this.sql.exec('SELECT estado,count(*) AS total FROM shopee_previa GROUP BY estado').toArray();
    return {...base,habilitado:habilitado(this.env),ultima:r?{iniciado:r.iniciado,
      estado:r.estado==='iniciado'&&Date.now()-r.iniciado>=COOLDOWN?'interrompido':r.estado, resumo:r.resumo?JSON.parse(r.resumo):null}:null,totais};
  }
  async executar(enviar=fetch,agora=Date.now()){
    if(!habilitado(this.env))return {...base,estado:'desativado_ou_credenciais_pendentes',chamadas:0};
    const sql=this.sql;
    // Reserva antes de qualquer rede; impede duas execuções concorrentes e limita a uma por hora.
    const reservado=sql.exec(`INSERT INTO shopee_fluxo(id,iniciado,estado,resumo) VALUES(1,?,'iniciado',NULL)
      ON CONFLICT(id) DO UPDATE SET iniciado=excluded.iniciado,estado='iniciado',resumo=NULL
      WHERE shopee_fluxo.iniciado<=? RETURNING id`,agora,agora-COOLDOWN).toArray().length;
    if(!reservado)return {...base,estado:'intervalo_minimo',chamadas:0};
    let chamadas=0;
    const concluir=(estado,extra={})=>{
      const resumo={...base,estado,chamadas,...extra};
      sql.exec('UPDATE shopee_fluxo SET estado=?,resumo=? WHERE id=1 AND iniciado=?',estado,JSON.stringify(resumo),agora);
      return resumo;
    };
    let reservaProduto=null;
    try{
      const captado=await captarShopee(this.env,enviar,agora);
      chamadas+=captado.chamadas;
      if(captado.estado!=='captado_para_validacao')return concluir(captado.estado);
      const candidatos=priorizarPreviaShopee(captado.produtos,Date.now());
      for(const candidato of candidatos){
        const origem=origemShopee(candidato.produto);
        // Identidade do produto precisa corresponder à URL e a validade deve continuar futura.
        if(!origem||origem.itemId!==candidato.id||candidato.validade<=Date.now())continue;
        const chave='shopee:'+origem.lojaId+':'+origem.itemId;
        const reservadoProduto=sql.exec("INSERT INTO shopee_previa(produto,estado,atualizado) VALUES(?,'iniciado',?) ON CONFLICT(produto) DO NOTHING RETURNING produto",chave,Date.now()).toArray().length;
        if(!reservadoProduto)continue;
        reservaProduto=chave;
        const gerado=await gerarLinkShopee(this.env,candidato.produto,enviar);
        chamadas+=Number(gerado.chamada);
        const valido=gerado.estado==='gerado_aguarda_validacao'&&gerado.itemId===origem.itemId&&gerado.lojaId===origem.lojaId&&candidato.validade>Date.now();
        const estado=valido?'aguarda_validacao':gerado.estado==='gerado_aguarda_validacao'?'validade_ou_identidade_invalida':gerado.estado;
        sql.exec('UPDATE shopee_previa SET estado=?,atualizado=?,link=? WHERE produto=?',estado,Date.now(),valido?gerado.link:null,chave);
        reservaProduto=null;
        // Nunca publicar ou alimentar a fila real com unidades/estoque/atribuição não comprovados.
        return concluir(estado,{captados:captado.produtos.length,candidatos:candidatos.length,
          ...(valido?{previa:{produto:chave,titulo:candidato.titulo,link:gerado.link,validade:candidato.validade,
            pontuacaoPrevia:candidato.pontuacaoPrevia,pendencias:candidato.pendencias}}:{})});
      }
      return concluir('sem_novos_candidatos',{captados:captado.produtos.length,candidatos:candidatos.length});
    }catch{
      if(reservaProduto)sql.exec("UPDATE shopee_previa SET estado='incerto',atualizado=? WHERE produto=? AND estado='iniciado'",Date.now(),reservaProduto);
      return concluir('interrompido');
    }
  }
}
