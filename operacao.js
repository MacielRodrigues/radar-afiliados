// Sinal de execução local, sem consultas externas ou identificadores de clientes.
const MIN=60000;
export class Operacao {
 constructor(sql){
  this.sql=sql;
  sql.exec("CREATE TABLE IF NOT EXISTS operacao_cron(id INTEGER PRIMARY KEY CHECK(id=1), execucao TEXT NOT NULL, inicio INTEGER NOT NULL, fim INTEGER, ultimo_ok INTEGER, estado TEXT NOT NULL)");
 }
 iniciar(agora=Date.now()){
  const execucao=crypto.randomUUID();
  this.sql.exec("INSERT INTO operacao_cron(id,execucao,inicio,estado) VALUES(1,?,?,'executando') ON CONFLICT(id) DO UPDATE SET execucao=excluded.execucao,inicio=excluded.inicio,fim=NULL,estado=excluded.estado",execucao,agora);
  return execucao;
 }
 concluir(execucao,estado,agora=Date.now()){
  if(!['ok','parcial','falha'].includes(estado))throw Error('Estado inválido');
  this.sql.exec("UPDATE operacao_cron SET fim=?, estado=?, ultimo_ok=CASE WHEN ?='ok' THEN ? ELSE ultimo_ok END WHERE id=1 AND execucao=? AND estado='executando'",agora,estado,estado,agora,execucao);
 }
 status(agora=Date.now()){
  const r=this.sql.exec("SELECT inicio,fim,ultimo_ok,estado FROM operacao_cron WHERE id=1").toArray()[0];
  const ultimos=this.sql.exec("SELECT estado,count(*) total FROM ofertas WHERE atualizado>=? AND atualizado<=? AND estado IN ('publicada','simulada','falhou','incerta','expirada','bloqueada_seguranca') GROUP BY estado",agora-1440*MIN,agora).toArray();
  let estado=r?.estado??'sem_registro';
  if(r&&agora-r.inicio>40*MIN)estado='atrasado';
  else if(estado==='executando'&&agora-r.inicio>3*MIN)estado='interrompido';
  return {estado,ultimoInicio:r?.inicio??null,ultimoFim:r?.fim??null,ultimoOk:r?.ultimo_ok??null,intervaloMinutos:15,
    resultados24h:Object.fromEntries(ultimos.map(x=>[x.estado,x.total]))};
 }
}
// A telemetria não deve impedir o funcionamento comercial se o armazenamento falhar.
export async function registrarCiclo(operacao,executar){
 let id=null,estado='falha';
 try{id=operacao.iniciar();}catch{console.log('Falha local no registro de início do ciclo');}
 try{estado=await executar();return estado;}
 finally{if(id)try{operacao.concluir(id,estado);}catch{console.log('Falha local no registro de fim do ciclo');}}
}
