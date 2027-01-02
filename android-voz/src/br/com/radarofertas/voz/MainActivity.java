package br.com.radarofertas.voz;

import android.app.Activity;
import android.content.Intent;
import android.content.ContentValues;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.view.View;
import android.widget.*;
import org.json.JSONObject;
import java.io.*;
import java.util.*;

public final class MainActivity extends Activity {
    private static final int OPEN=71, SAVE=72;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ArrayList<Voice> voices = new ArrayList<>();
    private TextToSpeech tts;
    private MediaPlayer player;
    private Spinner voicePicker, pacePicker;
    private TextView status, script, mode;
    private Button choose, demo, render, listen, save;
    private CheckBox confirm;
    private String text, requestId;
    private boolean ready, busy, preview=true, destroyed;
    private long expires;
    private File working, finished;
    private Runnable timeout;
    private final int green=Color.rgb(22,111,68), ink=Color.rgb(23,56,42);

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        deleteOld();
        ScrollView scroll = new ScrollView(this); scroll.setFillViewport(true);
        LinearLayout root=new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(22),dp(22),dp(22),dp(24)); root.setBackgroundColor(Color.rgb(247,250,247));
        scroll.addView(root); setContentView(scroll);
        TextView title=label("Radar Voz",29,ink);title.setTypeface(null,1);root.addView(title);
        root.addView(label("Locução offline para o Radar Afiliados",15,ink));
        mode=label("Versão de teste • não publica ofertas",14,green);root.addView(mode);
        choose=button(root,"Abrir roteiro do Radar (.json)",v->openPicker());
        demo=button(root,"Usar roteiro fictício para testar",v->loadDemo());
        script=label("Abra um roteiro exportado pelo estúdio.",17,ink);script.setPadding(0,dp(14),0,dp(14));root.addView(script);
        root.addView(label("Voz brasileira instalada (offline)",15,ink));
        voicePicker=new Spinner(this);root.addView(voicePicker);
        root.addView(label("Ritmo",15,ink));
        pacePicker=new Spinner(this);ArrayAdapter<String> pace=new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,new String[]{"Natural","Calmo","Dinâmico"});
        pacePicker.setAdapter(pace);root.addView(pacePicker);
        confirm=new CheckBox(this);confirm.setText("Confirmo que posso usar a voz escolhida neste teste. Antes de publicar, verificarei a licença comercial.");root.addView(confirm);
        confirm.setOnCheckedChangeListener((b,c)->update());
        render=button(root,"Gerar áudio WAV",v->generate());
        listen=button(root,"Ouvir áudio gerado",v->play());
        save=button(root,"Salvar WAV para o estúdio",v->savePicker());
        status=label("Procurando vozes offline…",15,ink);status.setPadding(0,dp(14),0,0);root.addView(status);
        root.addView(label("Depois, abra o estúdio no navegador e carregue o WAV na opção de áudio autorizado. O arquivo salvo será conferido byte a byte. Não há envio automático.",14,ink));
        tts=new TextToSpeech(this, result->main.post(()->initTts(result)));
        update();
    }
    private int dp(float x){return Math.round(x*getResources().getDisplayMetrics().density);}
    private TextView label(String value,int size,int color){TextView v=new TextView(this);v.setText(value);v.setTextSize(size);v.setTextColor(color);return v;}
    private Button button(LinearLayout root,String value,View.OnClickListener click){
        Button b=new Button(this);b.setText(value);b.setAllCaps(false);b.setTextColor(Color.WHITE);
        b.setBackgroundTintList(ColorStateList.valueOf(green));
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(8);root.addView(b,lp);
        b.setOnClickListener(click);return b;
    }
    private void initTts(int result){
        if(destroyed)return;
        if(result!=TextToSpeech.SUCCESS){status.setText("Motor de voz indisponível. Confira a síntese de voz nas configurações do Android.");return;}
        try{
            Set<Voice> all=tts.getVoices();
            if(all!=null) for(Voice v:all) {
                Locale locale=v.getLocale();
                if(locale!=null && "pt".equals(locale.getLanguage()) && "BR".equals(locale.getCountry()) && !v.isNetworkConnectionRequired() &&
                   (v.getFeatures()==null || !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))) voices.add(v);
            }
            voices.sort(Comparator.comparingInt(Voice::getQuality).reversed().thenComparing(Voice::getName));
            ArrayList<String> names=new ArrayList<>();for(Voice v:voices) names.add(v.getName()+" • qualidade "+v.getQuality());
            if(names.isEmpty())names.add("Nenhuma voz pt-BR offline instalada");
            voicePicker.setAdapter(new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,names));
            ArrayList<String> identifiers=new ArrayList<>();
            for(Voice v:voices) identifiers.add(v.getName());
            if(!identifiers.isEmpty()) voicePicker.setSelection(VozPreferences.preferredIndex(identifiers));
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener(){
                @Override public void onStart(String id){}
                @Override public void onDone(String id){main.post(()->complete(id));}
                @Override public void onError(String id){main.post(()->fail(id,"O motor não conseguiu sintetizar a voz."));}
                @Override public void onError(String id,int code){main.post(()->fail(id,"Falha na síntese local (código "+code+")."));}
            });
            ready=!voices.isEmpty();
            status.setText(ready?"Voz local encontrada. Abra um roteiro ou use o teste fictício.":"Instale uma voz em português (Brasil) para uso offline nas configurações do Android. Nenhuma voz online será usada.");
        }catch(Exception e){status.setText("Não foi possível listar as vozes locais.");}
        update();
    }
    private boolean valid(){return text!=null && expires>System.currentTimeMillis();}
    private void update(){
        if(render==null)return;
        choose.setEnabled(!busy);demo.setEnabled(!busy);voicePicker.setEnabled(!busy&&ready);pacePicker.setEnabled(!busy);
        render.setEnabled(!busy&&ready&&valid()&&confirm.isChecked());
        listen.setEnabled(!busy&&finished!=null&&valid());save.setEnabled(!busy&&finished!=null&&valid());
    }
    private void openPicker(){
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.setType("*/*");i.addCategory(Intent.CATEGORY_OPENABLE);
        startActivityForResult(i,OPEN);
    }
    private void loadDemo(){
        setRequest("Publicidade. Olha essa oferta do Radar. Confira o preço na loja. Podemos receber comissão.",true,System.currentTimeMillis()+3600000);
    }
    private void setRequest(String value,boolean isPreview,long validity){
        clearAudio();text=value;preview=isPreview;expires=validity;script.setText(value);
        mode.setText(preview?"PRÉVIA — NÃO PUBLICAR":"Roteiro importado • revise a voz e a oferta");
        status.setText(ready?"Roteiro pronto. Selecione a voz e gere o WAV.":"Roteiro pronto; nenhuma voz offline compatível.");
        update();
    }
    private void importJson(Uri uri) throws Exception{
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        try(InputStream in=getContentResolver().openInputStream(uri)){
            if(in==null)throw new IOException("Arquivo indisponível.");
            byte[] b=new byte[2048];int n;
            while((n=in.read(b))!=-1){if(out.size()+n>16384)throw new IOException("Roteiro acima de 16 KB.");out.write(b,0,n);}
        }
        JSONObject p=new JSONObject(out.toString("UTF-8"));
        if(p.length()!=4 || !"radar-voz-1".equals(p.get("schema")) || !(p.get("previa") instanceof Boolean) ||
                !(p.get("validade") instanceof Number) || !(p.get("roteiro") instanceof String))
            throw new IOException("Formato de roteiro do Radar inválido.");
        double timestamp=p.getDouble("validade");long expiry=p.getLong("validade");
        String value=p.getString("roteiro"), lower=value.toLowerCase(new Locale("pt","BR"));
        if(timestamp!=expiry || expiry<=System.currentTimeMillis())throw new IOException("Oferta vencida. Baixe um roteiro atualizado.");
        if(value.length()<8 || value.length()>240 || value.chars().anyMatch(c->c<32||c==127) ||
            value.contains("[[") || !lower.contains("publicidade") || !lower.contains("comissão"))
            throw new IOException("Roteiro inválido: preserve a identificação de publicidade e comissão.");
        setRequest(value,p.getBoolean("previa"),expiry);
    }
    private void generate(){
        if(!ready||busy||!valid()||!confirm.isChecked())return;
        int pos=voicePicker.getSelectedItemPosition();if(pos<0||pos>=voices.size())return;
        Voice voice=voices.get(pos);if(voice.isNetworkConnectionRequired())return;
        clearAudio();
        try{
            if(tts.setVoice(voice)!=TextToSpeech.SUCCESS)throw new IOException("Voz local indisponível.");
            Voice active=tts.getVoice();
            if(active==null||active.isNetworkConnectionRequired()||!voice.getName().equals(active.getName()))
                throw new IOException("Motor não confirmou a voz offline selecionada.");
            float[] rates={1.0f,.92f,1.10f};
            if(tts.setSpeechRate(rates[pacePicker.getSelectedItemPosition()])!=TextToSpeech.SUCCESS)throw new IOException("Ritmo indisponível.");
            working=File.createTempFile("radar-voz-",".wav",getCacheDir());
            requestId=UUID.randomUUID().toString(); final String id=requestId;busy=true;
            status.setText("Gerando WAV no aparelho…");update();
            int result=tts.synthesizeToFile(text,new Bundle(),working,id);
            if(result!=TextToSpeech.SUCCESS){fail(id,"Motor de voz recusou a síntese.");return;}
            timeout=()->fail(id,"O motor excedeu o tempo de síntese. Tente outra voz instalada.");
            main.postDelayed(timeout,45000);
        }catch(Exception e){fail(requestId,e.getMessage()==null?"Falha ao iniciar voz.":e.getMessage());}
    }
    private void complete(String id){
        if(destroyed||!busy||!Objects.equals(requestId,id))return;
        try{
            if(!valid())throw new IOException("Oferta venceu durante a geração.");
            double seconds=WavCheck.validate(working);
            if(timeout!=null)main.removeCallbacks(timeout);
            finished=working;working=null;requestId=null;busy=false;
            status.setText(String.format(new Locale("pt","BR"),"Áudio gerado: %.2f s. Ouça antes de salvar.",seconds));update();
        }catch(Exception e){fail(id,e.getMessage());}
    }
    private void fail(String id,String message){
        if(destroyed || !Objects.equals(requestId,id))return;
        if(timeout!=null)main.removeCallbacks(timeout);
        requestId=null;busy=false;if(tts!=null)tts.stop();
        if(working!=null)working.delete();working=null;
        status.setText(message==null?"Não foi possível gerar o WAV.":message);update();
    }
    private void play(){
        if(finished==null||!valid())return;releasePlayer();
        try{
            player=new MediaPlayer();player.setDataSource(finished.getAbsolutePath());player.prepare();player.start();
            player.setOnCompletionListener(p->releasePlayer());
        }catch(Exception e){releasePlayer();status.setText("Não foi possível ouvir o WAV.");}
    }
    private void savePicker(){
        if(busy)return;
        if(finished==null||!valid()){
            status.setText("Gere um novo áudio: o roteiro venceu ou o WAV está indisponível.");update();return;
        }
        if(Build.VERSION.SDK_INT>=29){saveDirect();return;}
        try{
            Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("audio/wav");i.putExtra(Intent.EXTRA_TITLE,VozPreferences.fileName(preview,System.currentTimeMillis()));
            startActivityForResult(i,SAVE);
        }catch(Exception e){status.setText("Não foi possível abrir o seletor de arquivos neste Android.");}
    }
    private void saveDirect(){
        Uri uri=null;
        try{
            WavCheck.validate(finished);
            String name=VozPreferences.fileName(preview,System.currentTimeMillis());
            ContentValues values=new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME,name);
            values.put(MediaStore.MediaColumns.MIME_TYPE,"audio/wav");
            values.put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/Radar Voz");
            values.put(MediaStore.MediaColumns.IS_PENDING,1);
            uri=getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);
            if(uri==null)throw new IOException("Não foi possível criar o arquivo em Downloads.");
            final Uri target=uri;
            AudioExport.writeVerified(finished,
                ()->getContentResolver().openOutputStream(target,"wt"),
                ()->getContentResolver().openInputStream(target));
            if(!valid())throw new IOException("Oferta venceu durante a gravação.");
            ContentValues done=new ContentValues();done.put(MediaStore.MediaColumns.IS_PENDING,0);
            if(getContentResolver().update(uri,done,null,null)!=1)throw new IOException("Não foi possível concluir o arquivo.");
            long bytes=AudioExport.verify(finished,()->getContentResolver().openInputStream(target));
            if(!valid())throw new IOException("Oferta venceu durante a gravação.");
            status.setText("WAV salvo e verificado: "+bytes+" bytes.\nDownloads/Radar Voz/"+name+"\nSelecione este arquivo no estúdio.");
            Toast.makeText(this,"WAV salvo e verificado!",Toast.LENGTH_LONG).show();
        }catch(Exception e){
            if(uri!=null){try{getContentResolver().delete(uri,null,null);}catch(Exception ignored){}}
            status.setText("Não foi possível salvar o áudio: "+(e.getMessage()==null?"falha no armazenamento.":e.getMessage()));
        }
        update();
    }
    @Override protected void onActivityResult(int code,int result,Intent intent){
        super.onActivityResult(code,result,intent);
        if(result!=RESULT_OK||intent==null||intent.getData()==null)return;
        try{
            if(code==OPEN){importJson(intent.getData());}
            else if(code==SAVE){
                if(finished==null||!valid())throw new IOException("Roteiro vencido ou áudio indisponível.");
                WavCheck.validate(finished);
                final Uri target=intent.getData();
                long bytes=AudioExport.writeVerified(finished,
                    ()->getContentResolver().openOutputStream(target,"wt"),
                    ()->getContentResolver().openInputStream(target));
                if(!valid())throw new IOException("Oferta venceu durante a gravação.");
                status.setText("WAV salvo e verificado: "+bytes+" bytes. Carregue-o no estúdio; nenhuma oferta foi enviada.");
            }
        }catch(Exception e){
            String message=e.getMessage()==null?"Falha ao acessar o arquivo.":e.getMessage();
            if(code==SAVE)message="WAV não confirmado. Não use o arquivo; tente salvar novamente. "+message;
            status.setText(message);
        }
        update();
    }
    private void releasePlayer(){if(player!=null){player.release();player=null;}}
    private void clearAudio(){releasePlayer();if(finished!=null)finished.delete();finished=null;}
    private void deleteOld(){File[] files=getCacheDir().listFiles();if(files!=null)for(File f:files)if(f.getName().startsWith("radar-voz-")&&f.getName().endsWith(".wav"))f.delete();}
    @Override protected void onDestroy(){destroyed=true;if(timeout!=null)main.removeCallbacks(timeout);if(tts!=null){tts.stop();tts.shutdown();}clearAudio();if(working!=null)working.delete();super.onDestroy();}
}
