package app.one.browser;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.text.InputType;
import android.util.Base64;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.Executor;
import java.util.function.Consumer;

// Only the native form and the session helper receive profile or login data.
final class OpenVpn {
    static final int PICK=73;
    private final Activity app;
    private final Executor worker;
    private volatile Process child;
    private volatile boolean closed;
    private String[] pending;
    OpenVpn(Activity app,Executor worker){this.app=app;this.worker=worker;}
    void choose(){
        pending=null;
        app.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),PICK);
    }
    void read(Uri uri,Runnable ready){
        if(uri==null||!"content".equals(uri.getScheme()))return;
        worker.execute(()->{
            try(InputStream in=app.getContentResolver().openInputStream(uri)){
                ByteArrayOutputStream file=new ByteArrayOutputStream();
                byte[] buf=new byte[8192];int n;
                while((n=in.read(buf))!=-1){
                    if(file.size()+n>262144)throw new IOException();
                    file.write(buf,0,n);
                }
                if(file.size()==0)throw new IOException();
                String profile=Base64.encodeToString(file.toByteArray(),Base64.NO_WRAP);
                app.runOnUiThread(()->{if(!closed&&!app.isFinishing())login(profile,ready);});
            }catch(Exception e){
                app.runOnUiThread(()->{if(!closed)Toast.makeText(app,"Choose a trusted .ovpn file up to 256 KB.",Toast.LENGTH_SHORT).show();});
            }
        });
    }
    private EditText field(LinearLayout group,String label,boolean password){
        EditText edit=new EditText(app);
        edit.setHint(label);edit.setSingleLine();edit.setSaveEnabled(false);
        edit.setInputType(InputType.TYPE_CLASS_TEXT|(password?InputType.TYPE_TEXT_VARIATION_PASSWORD:InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS));
        edit.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        group.addView(edit);return edit;
    }
    private static String encode(String s){return Base64.encodeToString(s.getBytes(StandardCharsets.UTF_8),Base64.NO_WRAP);}
    private void login(String profile,Runnable ready){
        LinearLayout group=new LinearLayout(app);
        group.setOrientation(LinearLayout.VERTICAL);
        int gap=(int)(22*app.getResources().getDisplayMetrics().density);
        group.setPadding(gap,0,gap,0);
        EditText user=field(group,"OpenVPN username",false);
        EditText password=field(group,"OpenVPN password",true);
        EditText identity=field(group,"Certificate hostname (if missing)",false);
        ScrollView scroll=new ScrollView(app);scroll.addView(group);
        AlertDialog form=new AlertDialog.Builder(app).setTitle("OpenVPN · Browser only")
            .setMessage("Use your provider’s OpenVPN login with a trusted profile. Connecting closes tabs and clears site data.")
            .setView(scroll).setNegativeButton("Cancel",null).setPositiveButton("Connect",null).create();
        form.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        form.setOnDismissListener(d->password.getText().clear());
        form.setOnShowListener(d->form.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String name=user.getText().toString().trim();
            if(name.isEmpty()||password.length()==0){Toast.makeText(app,"Enter your OpenVPN login.",Toast.LENGTH_SHORT).show();return;}
            pending=new String[]{profile,encode(name),encode(password.getText().toString()),encode(identity.getText().toString().trim())};
            form.dismiss();ready.run();
        }));
        form.show();
    }
    boolean running(){return child!=null;}
    boolean alive(){Process p=child;return p!=null&&p.isAlive();}
    void stop(){
        Process p=child;child=null;
        if(p!=null)p.destroy();
    }
    void close(){closed=true;pending=null;stop();}
    void connect(Consumer<String> success,Consumer<String> failure){
        String[] fields=pending;pending=null;
        if(fields==null){failure.accept("Choose a trusted .ovpn profile.");return;}
        worker.execute(()->{
            String problem="OpenVPN failed. Check the profile, login and server.";
            try{
                File helper=new File(app.getApplicationInfo().nativeLibraryDir,"libonevpn.so");
                Process p=new ProcessBuilder(helper.getAbsolutePath()).start();
                child=p;
                if(closed){stop();return;}
                BufferedWriter out=new BufferedWriter(new OutputStreamWriter(p.getOutputStream(),StandardCharsets.US_ASCII));
                for(String value:fields){out.write(value);out.newLine();}
                out.flush();
                String reply=new BufferedReader(new InputStreamReader(p.getInputStream(),StandardCharsets.US_ASCII)).readLine();
                if("IDENTITY".equals(reply))problem="Enter the certificate hostname from your provider for this IP-only profile.";
                if("PROFILE".equals(reply))problem="Use a current inline .ovpn profile with a CA and username authentication.";
                int port=Integer.parseInt(reply);
                if(port<=0||port>65535||!p.isAlive())throw new IOException();
                app.runOnUiThread(()->{if(!closed&&p==child)success.accept("http://127.0.0.1:"+port);});
                return;
            }catch(Exception e){stop();}
            finally{Arrays.fill(fields,null);}
            String message=problem;
            app.runOnUiThread(()->{if(!closed)failure.accept(message);});
        });
    }
}
