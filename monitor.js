// Contagem agregada via API oficial Telegram; não lê nomes ou dados dos inscritos.
const FUSO='America/Sao_Paulo';
const DIA=86400000;
const formato=new Intl.DateTimeFormat('en-CA',{timeZone:FUSO,year:'numeric',month:'2-digit',day:'2-digit'});
export const dataBrasilia=ms=>formato.format(ms);
export class MonitorInscritos{
  constructor(sql,env,chatId){
    this.sql=sql;this.env=env;this.chatId=chatId;
    sql.exec("CREATE TABLE IF NOT EXISTS inscritos_dia(dia TEXT PRIMARY KEY, estado TEXT NOT NULL, total INTEGER, atualizado INTEGER NOT NULL)");
  }
  status(){
    const rows=this.sql.exec("SELECT dia,estado,total,atualizado FROM inscritos_dia ORDER BY dia DESC LIMIT 30").toArray();
    const validas=rows.filter(x=>x.estado==='ok'&&Number.isSafeInteger(x.total));
    const ultimo=validas[0]||null, anterior=validas[1]||null;
    return {habilitado:this.env.MONITOR_INSCRITOS==='true',ultimaTentativa:rows[0]||null,
      atual:ultimo?.total??null,atualizado:ultimo?.atualizado??null,variacao:ultimo&&anterior?ultimo.total-anterior.total:null,
      desde:anterior?.dia??null,historico:validas.slice(0,14).reverse().map(x=>({dia:x.dia,total:x.total}))};
  }
  async atualizar(enviar=fetch,agora=Date.now()){
    if(this.env.MONITOR_INSCRITOS!=='true'||!this.env.TELEGRAM_BOT_TOKEN)return {estado:'desativado',chamadas:0};
    const dia=dataBrasilia(agora),sql=this.sql;
    // Reserva o dia antes da chamada; não repete em caso de falha ou concorrência.
    if(!sql.exec("INSERT INTO inscritos_dia(dia,estado,atualizado) VALUES(?,'iniciado',?) ON CONFLICT(dia) DO NOTHING RETURNING dia",dia,agora).toArray().length)
      return {estado:'ja_consultado',chamadas:0};
    let estado='falha',total=null;
    try{
      const r=await enviar('https://api.telegram.org/bot'+this.env.TELEGRAM_BOT_TOKEN+'/getChatMemberCount',{
        method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(10000),
        body:JSON.stringify({chat_id:this.chatId})});
      if(r.ok){
        const j=await r.json();
        if(j.ok===true&&Number.isSafeInteger(j.result)&&j.result>=0){estado='ok';total=j.result;}
      }
    }catch{/* Mantém a última contagem válida. */}
    sql.exec('UPDATE inscritos_dia SET estado=?,total=?,atualizado=? WHERE dia=?',estado,total,agora,dia);
    sql.exec('DELETE FROM inscritos_dia WHERE dia<?',dataBrasilia(agora-90*DIA));
    return {estado,chamadas:1};
  }
}
