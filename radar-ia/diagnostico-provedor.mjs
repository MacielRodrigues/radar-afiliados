// Diagnóstico limitado a códigos conhecidos. Nenhuma mensagem bruta ou credencial é persistida.
export const DIA=86400000;
export function classificarHTTP(status){
 if(status===429)return 'limite_provedor';
 if(status===402)return 'bloqueio_financeiro';
 if(status===401||status===403)return 'acesso_negado';
 if(status===503||status===502||status===504)return 'indisponibilidade_temporaria';
 if(status===408)return 'tempo_esgotado';
 if(status===400||status===422)return 'configuracao_invalida';
 if(status===404||status===410)return 'modelo_indisponivel';
 return 'falha_provedor';
}
export function classificarExcecao(erro,padrao='falha_provedor'){
 return erro?.name==='TimeoutError'||erro?.name==='AbortError'?'tempo_esgotado':padrao;
}
export function classificarCloudflare(erro,padrao='falha_provedor'){
 // A API do binding pode entregar o código no objeto ou na mensagem; nunca devolvemos a mensagem.
 const s=String(erro?.message??'');
 const tem=c=>Number(erro?.code)===c||new RegExp('\\b'+c+'\\b').test(s);
 if(tem(5035)||tem(402))return 'bloqueio_financeiro';
 if(tem(3036))return 'limite_provedor';
 if(tem(3040))return 'indisponibilidade_temporaria';
 if(tem(3023))return 'conta_bloqueada';
 if(tem(5007)||tem(3042)||tem(5028))return 'modelo_indisponivel';
 if(tem(3007)||tem(3008))return 'tempo_esgotado';
 if(tem(429))return 'limite_provedor';
 if(tem(403)||tem(401))return 'acesso_negado';
 if(tem(503)||tem(502)||tem(504))return 'indisponibilidade_temporaria';
 return classificarExcecao(erro,padrao);
}
export function esperaHTTP(res,agora=Date.now()){
 if(![429,503,502,504].includes(res.status))return null;
 const v=res.headers.get('Retry-After')?.trim();
 if(!v)return null;
 const ate=/^\d+$/.test(v)?agora+Number(v)*1000:Date.parse(v);
 return Number.isSafeInteger(ate)&&ate>agora&&ate<=8640000000000000?ate:null;
}
export async function falhaHTTP(res){
 const estado=classificarHTTP(res.status),aguardarAte=esperaHTTP(res);
 try{await res.body?.cancel();}catch{/* preserva o código recebido */}
 return aguardarAte?{estado,aguardarAte}:{estado};
}
// Tabela auxiliar independente: mantém horário original e dados existentes intactos.
const criar=sql=>sql.exec('CREATE TABLE IF NOT EXISTS radar_ia_espera (provedor TEXT PRIMARY KEY, ate INTEGER NOT NULL)');
export function proximaPermitida(sql,id,horario){
 criar(sql);
 const row=sql.exec('SELECT ate FROM radar_ia_espera WHERE provedor=?',id).toArray()[0];
 return Math.max(horario==null?0:horario+DIA,row?.ate??0)||null;
}
export function reservarDiagnostico(sql,t,id,agora){
 criar(sql);
 // Checagem e reserva em uma única instrução SQLite para compartilhar com testes individuais.
 return sql.exec("INSERT INTO "+t+" SELECT 1,?,'iniciado' WHERE NOT EXISTS (SELECT 1 FROM radar_ia_espera WHERE provedor=? AND ate>?) ON CONFLICT(id) DO UPDATE SET horario=excluded.horario,estado='iniciado' WHERE "+t+".horario<=? RETURNING horario",agora,id,agora,agora-DIA).toArray().length===1;
}
export function guardarEspera(sql,id,r,agora){
 if(!Number.isSafeInteger(r?.aguardarAte)||r.aguardarAte<=agora+DIA||r.aguardarAte>8640000000000000)return;
 criar(sql);
 sql.exec('INSERT INTO radar_ia_espera VALUES(?,?) ON CONFLICT(provedor) DO UPDATE SET ate=max(ate,excluded.ate)',id,r.aguardarAte);
}
