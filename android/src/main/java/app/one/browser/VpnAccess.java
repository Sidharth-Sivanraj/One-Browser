package app.one.browser;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.*;
import android.os.Build;
import android.text.InputType;
import android.view.WindowManager;
import android.widget.*;
import java.util.function.Consumer;

// Credentials go straight to Android's IKEv2 profile store. They never enter WebView.
final class VpnAccess {
    static final int CONSENT=32;
    private final Activity app;
    private final SharedPreferences storage;
    private boolean started;
    private String session;
    VpnAccess(Activity app){
        this.app=app;
        storage=app.getSharedPreferences("vpn",Context.MODE_PRIVATE);
    }
    boolean supported(){
        return Build.VERSION.SDK_INT>=30&&app.getPackageManager().hasSystemFeature(PackageManager.FEATURE_IPSEC_TUNNELS);
    }
    boolean ready(){return supported()&&storage.getBoolean("saved",false);}
    void consent(boolean granted){storage.edit().putBoolean("saved",granted).apply();}
    private EditText field(LinearLayout group,String hint,boolean password){
        EditText input=new EditText(app);
        input.setHint(hint);input.setSingleLine(true);input.setSaveEnabled(false);
        input.setInputType(InputType.TYPE_CLASS_TEXT|(password?InputType.TYPE_TEXT_VARIATION_PASSWORD:InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS));
        group.addView(input);return input;
    }
    void setup(Consumer<String> result){
        if(!supported()){result.accept("IKEv2 requires Android 11 or newer with IPsec support.");return;}
        if(started){result.accept("Turn off VPN before changing the profile.");return;}
        LinearLayout group=new LinearLayout(app);
        group.setOrientation(LinearLayout.VERTICAL);
        int gap=(int)(22*app.getResources().getDisplayMetrics().density);
        group.setPadding(gap,0,gap,0);
        EditText host=field(group,"Server hostname",false);
        EditText id=field(group,"IKE identity (defaults to username)",false);
        EditText username=field(group,"VPN username",false);
        EditText password=field(group,"VPN password",true);
        ScrollView scroll=new ScrollView(app);scroll.addView(group);
        AlertDialog form=new AlertDialog.Builder(app).setTitle("IKEv2 VPN")
            .setMessage("Use your provider’s IKEv2 login and a server with a system-trusted certificate. Android saves this profile.")
            .setView(scroll).setNegativeButton("Cancel",null).setPositiveButton("Save",null).create();
        form.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        form.setOnDismissListener(d->password.getText().clear());
        form.setOnShowListener(d->form.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String server=host.getText().toString().trim(),identity=id.getText().toString().trim();
            String user=username.getText().toString().trim();
            if(!server.matches("[A-Za-z0-9][A-Za-z0-9.-]{0,252}")||user.isEmpty()||password.length()==0){
                Toast.makeText(app,"Enter a hostname, username and password.",Toast.LENGTH_SHORT).show();return;
            }
            try{
                Ikev2VpnProfile profile=new Ikev2VpnProfile.Builder(server,identity.isEmpty()?user:identity)
                    .setAuthUsernamePassword(user,password.getText().toString(),null).build();
                Intent approval=app.getSystemService(VpnManager.class).provisionVpnProfile(profile);
                form.dismiss();
                if(approval!=null)app.startActivityForResult(approval,CONSENT);
                else {consent(true);result.accept("");}
            }catch(RuntimeException e){form.dismiss();result.accept("Android could not save the VPN profile.");}
        }));
        form.show();
    }
    void forget(Consumer<String> result){
        if(!ready()||started){result.accept("Turn off the VPN before removing it.");return;}
        new AlertDialog.Builder(app).setTitle("Delete this VPN profile?")
            .setMessage("Android will remove the credentials saved for One Browser.")
            .setNegativeButton("Cancel",null).setPositiveButton("Delete",(d,k)->{
                try{app.getSystemService(VpnManager.class).deleteProvisionedVpnProfile();consent(false);result.accept("");}
                catch(RuntimeException e){result.accept("Could not remove the VPN profile.");}
            }).show();
    }
    private boolean active(){
        ConnectivityManager cm=app.getSystemService(ConnectivityManager.class);
        NetworkCapabilities caps=cm.getNetworkCapabilities(cm.getActiveNetwork());
        return caps!=null&&caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN);
    }
    void start(){
        if(!ready())throw new IllegalStateException("Set up an IKEv2 VPN first.");
        if(active())throw new IllegalStateException("Another VPN is active. Disconnect it before switching.");
        VpnManager manager=app.getSystemService(VpnManager.class);
        if(Build.VERSION.SDK_INT>=33)session=manager.startProvisionedVpnProfileSession();
        else manager.startProvisionedVpnProfile();
        started=true;
    }
    boolean connected(){
        if(!started||!active())return false;
        if(Build.VERSION.SDK_INT<33)return true;
        VpnProfileState state=app.getSystemService(VpnManager.class).getProvisionedVpnProfileState();
        return state!=null&&state.getState()==VpnProfileState.STATE_CONNECTED&&session!=null&&session.equals(state.getSessionId());
    }
    void stop(){
        if(!started)return;
        app.getSystemService(VpnManager.class).stopProvisionedVpnProfile();
        started=false;session=null;
    }
}
