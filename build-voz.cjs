// Build only: standalone GPL-3 speech engine in its own Web Worker.
// No remote calls while synthesizing, no access to the Radar application.
const fs=require('node:fs');
const path=require('node:path');
const {gzipSync}=require('node:zlib');
const root=path.dirname(require.resolve('mespeak/package.json'));
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const out=path.join(__dirname,'public','voz');
fs.mkdirSync(out,{recursive:true});
const bundle=`/*! meSpeak / eSpeak: GPL-3.0. Copyright Norbert Landsteiner and contributors.
 * Sources: https://github.com/mikolalysenko/mespeak/tree/master
 * Original project: https://www.masswerk.at/mespeak/ and https://espeak.sourceforge.net/
 * Package: mespeak@2.0.2, exact dependency and integrity in package-lock.json.
 * Radar standalone adapter: GPL-3.0 for this worker. */
const ModuleEspeak = { exports: {} };
(function(module,exports){
${read('src/ESpeak.js')}
})(ModuleEspeak,ModuleEspeak.exports);
const ModuleSpeak = { exports: {} };
(function(module,exports,require){
${read('src/index.js')}
})(ModuleSpeak,ModuleSpeak.exports,(name)=>{if(name==='./ESpeak.js')return ModuleEspeak.exports;throw Error('Unknown module');});
const TTS=ModuleSpeak.exports;
TTS.loadConfig(${read('src/mespeak_config.json')});
TTS.loadVoice(${read('voices/pt.json')});
self.onmessage=({data})=>{
 try {
  if(typeof data!=='string'||data.length<1||data.length>260)throw Error('Roteiro inválido.');
  let result;
  for(const speed of [166,182,198]){
   const bytes=TTS.speak(data,{voice:'pt',rawdata:'array',speed,amplitude:100});
   if(!bytes||bytes.length<45)throw Error('Motor sem áudio.');
   const wav=Uint8Array.from(bytes);
   if(wav.length <= 44+44100*11.4){result=wav.buffer;break;}
  }
  if(!result)throw Error('Roteiro longo demais para 12 segundos.');
  self.postMessage({wav:result},[result]);
 } catch(e) {self.postMessage({error:String(e.message||'Falha na síntese.')});}
};
`;
fs.writeFileSync(path.join(out,'motor.js'),bundle);
const gzip=gzipSync(bundle,{level:9});
fs.writeFileSync(path.join(out,'motor.js.gz'),gzip);
fs.writeFileSync(path.join(__dirname,'voz-compacta.js'),'// Generated standalone GPL-3.0 meSpeak engine. Rebuild: npm run build:voz.\nexport const motorVozGzip = '+JSON.stringify(gzip.toString('base64'))+';\n');
console.log('Motor local pt-BR:',Buffer.byteLength(bundle),'bytes; comprimido:',gzip.length,'bytes');
