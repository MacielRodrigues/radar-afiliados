// Diagnóstico somente leitura da fila comercial, sem publicar nem registrar ofertas.
const DIA=86400000;
export const META_24H=6;
export function reposicao(sql,agora=Date.now(),ativo=false){
  const r=sql.exec(`SELECT
    COALESCE(SUM(CASE WHEN real_envio=1 AND (validade IS NULL OR validade>max(horario,?)) THEN 1 ELSE 0 END),0) AS pendentes,
    COALESCE(SUM(CASE WHEN real_envio=1 AND horario<=? AND (validade IS NULL OR validade>max(horario,?)) THEN 1 ELSE 0 END),0) AS proximas24h,
    COALESCE(SUM(CASE WHEN real_envio=1 AND horario<=? AND (validade IS NULL OR validade>max(horario,?)) THEN 1 ELSE 0 END),0) AS vencidasAgenda,
    COALESCE(SUM(CASE WHEN real_envio=1 AND validade IS NOT NULL AND validade<=max(horario,?) THEN 1 ELSE 0 END),0) AS semValidade,
    COALESCE(SUM(CASE WHEN real_envio=0 THEN 1 ELSE 0 END),0) AS simulacoes,
    MIN(CASE WHEN real_envio=1 AND (validade IS NULL OR validade>max(horario,?)) THEN horario END) AS proxima
    FROM ofertas WHERE estado='agendada'`,agora,agora+DIA,agora,agora,agora,agora,agora).toArray()[0];
  return {...r,meta24h:META_24H,faltam:Math.max(0,META_24H-r.proximas24h),
    estado:!ativo?'publicacao_desativada':r.proximas24h===0?'sem_ofertas':r.proximas24h<META_24H?'repor':'abastecida',
    atualizado:agora};
}
