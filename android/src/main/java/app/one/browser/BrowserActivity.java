package app.one.browser;

import android.annotation.SuppressLint;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.util.Rational;
import android.util.SparseArray;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import androidx.webkit.ProxyConfig;
import androidx.webkit.ProxyController;
import androidx.webkit.ScriptHandler;
import androidx.webkit.WebStorageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

@SuppressLint("SetJavaScriptEnabled")
public class BrowserActivity extends Activity {
    private final SparseArray<Tab> tabs=new SparseArray<>();
    private final List<ContentExtension> extensions=new ArrayList<>();
    private final AtomicInteger blocked=new AtomicInteger();
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final Handler ui=new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private WebView shell;
    private VpnAccess vpn;
    private OpenVpn openVpn;
    private WebView probe;
    private boolean networkLocked,checkingVpn;
    private Policy policy;
    private SharedPreferences prefs;
    private String shield,reader,emptyCheck,videoCheck,proxy="";
    private int skipMask=7;
    private String pageScript(){return shield.replace("/*oneSkipMask*/7",Integer.toString(skipMask));}
    private int selected,top,lastBlocked;
    private boolean ready,busy,exiting,disposed,documentStart;
    private String mini="";
    private boolean menuOverlay;
    private int sourceWidth,sourceHeight;
    private Rect videoFrame;
    private final Runnable checkPinnedPlayback=()->{
        if(!disposed&&!mini.isEmpty()&&isInPictureInPictureMode())controlMedia("pinned");
    };
    private final Runnable checkNextPlayback=()->{
        if(!disposed&&!mini.isEmpty()&&isInPictureInPictureMode())controlMedia("afterTrack");
    };
    private String pendingHome;
    private boolean cleaned;
    private int playerVolume;
    private String actionPage="";
    private LinearLayout volumePanel;
    private SeekBar levelBar;
    private TextView levelText;
    private TextView pauseLabel;
    private final Runnable exitControls=()->setActionPage("");
    private boolean playing,polling,needsTap;
    private int ticks,autoPip;
    private boolean pipSupported;
    private Rational aspect;
    private View full;
    private WebChromeClient.CustomViewCallback fullCallback;

    private static JSONObject data(Object... pairs){
        JSONObject result=new JSONObject();
        try{for(int i=0;i<pairs.length;i+=2)result.put((String)pairs[i],pairs[i+1]);}
        catch(JSONException e){throw new IllegalArgumentException(e);}
        return result;
    }
    private void emit(JSONObject message){
        if(ready&&!disposed&&!exiting)shell.evaluateJavascript("receive("+message+")",null);
    }
    private void note(String text){
        Toast.makeText(this,text,Toast.LENGTH_SHORT).show();
    }
    private final Runnable counter=new Runnable(){
        @Override public void run(){
            if(disposed)return;
            if(!busy&&!networkLocked&&openVpn.running()&&!openVpn.alive()){
                networkLocked=true;openVpn.stop();
                if(!mini.isEmpty())restorePlayer();
                hideFull();
                for(int i=0;i<tabs.size();i++)tabs.valueAt(i).view.stopLoading();
                emit(data("type","openVpnLost"));
            }
            int n=blocked.get();
            if(lastBlocked!=n){lastBlocked=n;emit(data("type","blocked","value",n));}
            if(!polling&&++ticks%2==0){
                if(!mini.isEmpty())controlMedia("state");
                else if(canAutoPip(tabs.get(selected)))controlMedia("autopip");
            }
            ui.postDelayed(this,500);
        }
    };
    private static void restrict(WebView view){
        WebSettings s=view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setGeolocationEnabled(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        view.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        view.setSaveEnabled(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view,false);
    }
    @Override protected void onCreate(Bundle saved){
        super.onCreate(saved);
        prefs=getSharedPreferences("settings",MODE_PRIVATE);
        vpn=new VpnAccess(this);
        openVpn=new OpenVpn(this,worker);
        pipSupported=getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
        root=new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(21,21,31));
        root.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->fitVideoFrame());
        root.setOnApplyWindowInsetsListener((v,w)->{
            if(isInPictureInPictureMode()){
                v.setPadding(0,0,0,0);
                return Build.VERSION.SDK_INT>=30?WindowInsets.CONSUMED:w.consumeSystemWindowInsets();
            }
            if(Build.VERSION.SDK_INT>=30){
                android.graphics.Insets inset=w.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.ime()|WindowInsets.Type.displayCutout());
                v.setPadding(inset.left,inset.top,inset.right,inset.bottom);
                return WindowInsets.CONSUMED;
            }
            v.setPadding(w.getSystemWindowInsetLeft(),w.getSystemWindowInsetTop(),w.getSystemWindowInsetRight(),w.getSystemWindowInsetBottom());
            return w.consumeSystemWindowInsets();
        });
        if(Build.VERSION.SDK_INT>=30)getWindow().setDecorFitsSystemWindows(false);
        setContentView(root);
        // Read the blocklist in parallel with WebView startup and session cleanup.
        worker.execute(()->{
            try{
                policy=new Policy(getAssets());
                shield=Policy.read(getAssets(),"filter.js");
                reader=Policy.read(getAssets(),"reader.js");
                emptyCheck=Policy.read(getAssets(),"empty.js");
                videoCheck=Policy.read(getAssets(),"video-check.js");
                String home=Policy.read(getAssets(),"shell.html");
                ui.post(()->{pendingHome=home;startIfReady();});
            }catch(IOException err){ui.post(()->{note("Missing browser assets");finish();});}
        });
        IntentFilter actions=new IntentFilter(getPackageName()+".PLAYER");
        if(Build.VERSION.SDK_INT>=33)registerReceiver(playerActions,actions,Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(playerActions,actions);
        shell=new WebView(this);
        shell.setBackgroundColor(Color.TRANSPARENT);
        restrict(shell);
        shell.getSettings().setBlockNetworkLoads(true);
        shell.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
        });
        shell.addJavascriptInterface(new Bridge(),"OneHost");
        root.addView(shell,new FrameLayout.LayoutParams(-1,-1));
        documentStart=WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
        purge(()->{cleaned=true;startIfReady();});
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
            android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::goBack);
    }
    private void startIfReady(){
        if(disposed||!cleaned||pendingHome==null)return;
        configureWorkers();
        shell.loadDataWithBaseURL("https://one.invalid/",pendingHome,"text/html","UTF-8",null);
        pendingHome=null;
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        setIntent(intent);
        if(ready&&!busy&&intent.getData()!=null&&Policy.web(intent.getData()))
            emit(data("type","external","url",intent.getDataString()));
    }
    private void configureWorkers(){
        ServiceWorkerController sw=ServiceWorkerController.getInstance();
        sw.getServiceWorkerWebSettings().setAllowContentAccess(false);
        sw.getServiceWorkerWebSettings().setAllowFileAccess(false);
        sw.getServiceWorkerWebSettings().setCacheMode(WebSettings.LOAD_NO_CACHE);
        sw.setServiceWorkerClient(new ServiceWorkerClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request){
                return filter(request);
            }
        });
    }
    private WebResourceResponse filter(WebResourceRequest req){
        Uri uri=req.getUrl();
        if(Policy.web(uri)&&policy.block(uri)){
            blocked.incrementAndGet();
            return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",
                Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(new byte[0]));
        }
        return null;
    }
    private final class Bridge {
        @JavascriptInterface public void post(String message){
            ui.post(()->{
                try {if(!disposed)dispatch(new JSONObject(message));}
                catch(Exception ex){note("That action is unavailable.");}
            });
        }
    }
    private Rect readVideoFrame(JSONArray box){
        if(box==null||box.length()!=4)return null;
        Rect rect=new Rect();
        int[] edges=new int[4];
        for(int i=0;i<4;i++){
            double edge=box.optDouble(i,Double.NaN);
            if(!Double.isFinite(edge)||edge<-.02||edge>1.02)return null;
            edges[i]=(int)Math.round(Math.max(0,Math.min(1,edge))*(i%2==0?sourceWidth:sourceHeight));
        }
        rect.set(edges[0],edges[1],edges[2],edges[3]);
        return rect.width()>=32&&rect.height()>=32?rect:null;
    }
    private void fitVideoFrame(){
        Tab tab=tabs.get(selected);
        if(videoFrame==null||tab==null||!isInPictureInPictureMode())return;
        // Crop the original WebView to the video. Resizing the pinned window
        // only changes this transform, so the page never switches layouts.
        float w=root.getWidth(),h=root.getHeight();
        if(w<=0||h<=0)return;
        float scale=Math.min(w/videoFrame.width(),h/videoFrame.height());
        WebView view=tab.view;
        view.setClipBounds(videoFrame);
        view.setPivotX(0);view.setPivotY(0);
        view.setScaleX(scale);view.setScaleY(scale);
        view.setTranslationX((w-scale*videoFrame.width())/2-scale*videoFrame.left);
        view.setTranslationY((h-scale*videoFrame.height())/2-scale*videoFrame.top);
    }
    private void layoutTabs(){
        boolean pip=isInPictureInPictureMode();
        boolean music=mini.equals("music");
        if(pip && selected!=0 && mini.equals("pip"))shell.setVisibility(View.GONE);
        else shell.setVisibility(View.VISIBLE);
        for(int i=0;i<tabs.size();i++){
            Tab t=tabs.valueAt(i);
            t.view.setVisibility(t.id==selected?View.VISIBLE:View.INVISIBLE);
            t.view.setImportantForAccessibility(menuOverlay||music?View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS:View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
            FrameLayout.LayoutParams layout=(FrameLayout.LayoutParams)t.view.getLayoutParams();
            boolean keepSize=(music||videoFrame!=null)&&t.id==selected&&sourceWidth>0&&sourceHeight>0;
            int width=keepSize?sourceWidth:FrameLayout.LayoutParams.MATCH_PARENT;
            int height=keepSize?sourceHeight:FrameLayout.LayoutParams.MATCH_PARENT;
            int margin=pip?0:top;
            if(margin!=layout.topMargin||layout.width!=width||layout.height!=height){
                layout.topMargin=margin;layout.width=width;layout.height=height;
                t.view.setLayoutParams(layout);
            }
        }
        if(music||menuOverlay)shell.bringToFront();
        else if(tabs.get(selected)!=null&&full==null)tabs.get(selected).view.bringToFront();
        fitVideoFrame();
        updatePauseLabel();
        if(volumePanel!=null)volumePanel.bringToFront();
    }
    private void updatePauseLabel(){
        // Some streams stop drawing frames when paused, leaving a black window.
        if(!mini.equals("pip")||playing||!actionPage.isEmpty()){
            if(pauseLabel!=null){root.removeView(pauseLabel);pauseLabel=null;}
            return;
        }
        if(pauseLabel==null){
            pauseLabel=new TextView(this);
            pauseLabel.setTextSize(12);
            pauseLabel.setTextColor(Color.WHITE);
            pauseLabel.setBackgroundColor(0xcc161622);
            pauseLabel.setPadding(dp(10),dp(4),dp(10),dp(4));
            FrameLayout.LayoutParams label=new FrameLayout.LayoutParams(-2,-2,Gravity.CENTER_HORIZONTAL|Gravity.TOP);
            label.topMargin=dp(8);
            root.addView(pauseLabel,label);
        }
        pauseLabel.setText(needsTap?"Expand and tap Play on page":"Paused");
        pauseLabel.bringToFront();
    }
    private class Tab extends WebViewClient {
        final int id;
        final WebView view;
        String url="";
        boolean loading,dead,failed;
        int revision;
        private final Runnable requireGesture=this::restoreGesture;
        private void restoreGesture(){
            if(!dead)view.getSettings().setMediaPlaybackRequiresUserGesture(true);
        }
        void playFromControl(String command,ValueCallback<String> callback){
            playFromControl(command,callback,false);
        }
        void playFromControl(String command,ValueCallback<String> callback,boolean next){
            // System PiP actions originate outside WebView. Next can swap
            // the media source asynchronously after the click returns.
            view.getSettings().setMediaPlaybackRequiresUserGesture(false);
            ui.removeCallbacks(requireGesture);
            ui.postDelayed(requireGesture,next?1200:500);
            view.evaluateJavascript(command,result->{
                if(!next){ui.removeCallbacks(requireGesture);requireGesture.run();}
                if(callback!=null)callback.onReceiveValue(result);
            });
        }
        ScriptHandler registered;
        void configureScripts(){
            if(!documentStart)return;
            if(registered!=null)registered.remove();
            registered=WebViewCompat.addDocumentStartJavaScript(view,pageScript(),Collections.singleton("*"));
        }
        String initialGet;
        void open(String address,boolean fresh){
            revision++;
            initialGet=fresh?address:null;
            url=address;failed=false;loading=true;
            Map<String,String> headers=new HashMap<>();
            headers.put("DNT","1");headers.put("Sec-GPC","1");
            view.loadUrl(address,headers);
        }
        void cancelRetry(){revision++;initialGet=null;}
        void retry(int token){
            if(!dead&&token==revision&&initialGet!=null)open(initialGet,false);
        }
        boolean currentVideo(int token,String address){
            return !dead&&!failed&&!disposed&&!exiting&&!busy&&!networkLocked&&!menuOverlay&&id==selected&&
                    mini.isEmpty()&&full==null&&token==revision&&address.equals(url)&&address.equals(view.getUrl());
        }
        void checkVideo(String address){
            int token=revision;
            if(!currentVideo(token,address))return;
            view.evaluateJavascript(videoCheck,result->{
                if("true".equals(result)&&currentVideo(token,address)){
                    cancelRetry();
                    view.reload();
                }
            });
        }
        Tab(int id){
            this.id=id;
            view=new WebView(BrowserActivity.this);
            restrict(view);
            WebSettings s=view.getSettings();
            s.setDomStorageEnabled(true);
            s.setUseWideViewPort(true);
            s.setLoadWithOverviewMode(true);
            s.setBuiltInZoomControls(true);
            s.setDisplayZoomControls(false);
            s.setMediaPlaybackRequiresUserGesture(true);
            s.setSafeBrowsingEnabled(true);
            view.setWebViewClient(this);
            view.setWebChromeClient(new WebChromeClient(){
                @Override public boolean onCreateWindow(WebView v,boolean dialog,boolean gesture,Message result){
                    blocked.incrementAndGet();return false;
                }
                @Override public void onReceivedTitle(WebView v,String title){update();}
                @Override public void onPermissionRequest(PermissionRequest r){r.deny();}
                @Override public boolean onJsAlert(WebView v,String url,String message,JsResult result){result.cancel();return true;}
                @Override public boolean onJsConfirm(WebView v,String url,String message,JsResult result){result.cancel();return true;}
                @Override public boolean onJsPrompt(WebView v,String url,String message,String def,JsPromptResult result){result.cancel();return true;}
                @Override public void onShowCustomView(View v,CustomViewCallback cb){
                    if(full!=null||id!=selected){cb.onCustomViewHidden();return;}
                    full=v;fullCallback=cb;root.addView(v,new FrameLayout.LayoutParams(-1,-1));
                }
                @Override public void onHideCustomView(){hideFull();}
            });
            configureScripts();
            view.setDownloadListener((u,agent,disposition,mime,length)->note("Downloads are disabled"));
            root.addView(view,new FrameLayout.LayoutParams(-1,-1));
            tabs.put(id,this);layoutTabs();
        }
        void update(){
            if(dead||failed||busy)return;
            emit(data("type","page","id",id,"url",url,"title",Objects.toString(view.getTitle(),""),
                    "loading",loading,"back",view.canGoBack(),"forward",view.canGoForward()));
        }
        void fail(String message){
            if(dead)return;
            failed=true;loading=false;
            emit(data("type","fail","id",id,"value",message));
        }
        @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
            Uri dest=r.getUrl();
            if(!r.isForMainFrame())return !Policy.web(dest)&&!"about".equals(dest.getScheme())&&!"blob".equals(dest.getScheme());
            if(!Policy.web(dest)||policy.block(dest)||((r.isRedirect()||!r.hasGesture())&&!Policy.sameSite(url,dest))){
                blocked.incrementAndGet();
                cancelRetry();
                if(v.getUrl()==null||"about:blank".equals(v.getUrl()))fail("Automatic redirect blocked.");
                else {loading=false;url=v.getUrl();update();note("Navigation blocked");}
                return true;
            }
            if(r.hasGesture()&&!r.isRedirect())cancelRetry();
            return false;
        }
        @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest request){return filter(request);}
        @Override public void onPageStarted(WebView v,String address,Bitmap favicon){
            if(dead)return;
            requireGesture.run();
            revision++;failed=false;loading=true;url=address;
            if(!documentStart)v.evaluateJavascript(pageScript(),null);
            update();
        }
        @Override public void doUpdateVisitedHistory(WebView v,String address,boolean reload){
            if(Policy.web(Uri.parse(address)))url=address;
            update();
        }
        @Override public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError err){
            if(dead||!req.isForMainFrame()||!req.getUrl().toString().equals(url))return;
            int token=revision;
            int code=err.getErrorCode();
            boolean network=code==ERROR_CONNECT||code==ERROR_TIMEOUT||code==ERROR_IO||code==ERROR_HOST_LOOKUP;
            if(network&&initialGet!=null&&"GET".equals(req.getMethod())){
                failed=true;
                ui.postDelayed(()->retry(token),500);
            }else fail("Could not open this page. "+err.getDescription());
        }
        @Override public void onPageFinished(WebView v,String address){
            if(dead||failed||!address.equals(v.getUrl()))return;
            loading=false;
            if(Policy.web(Uri.parse(address))){
                url=address;
                if(!documentStart)v.evaluateJavascript(pageScript(),null);
                for(ContentExtension ext:extensions)try{v.evaluateJavascript(ext.forPage(url),null);}catch(JSONException ignored){}
                if(initialGet!=null){
                    int token=revision;
                    ui.postDelayed(()->{
                        if(dead||revision!=token||initialGet==null)return;
                        v.evaluateJavascript(emptyCheck,result->{
                            if("true".equals(result))retry(token);
                            else if(revision==token)initialGet=null;
                        });
                    },1500);
                }
            }
            update();
        }
        void destroy(){
            ui.removeCallbacks(requireGesture);
            dead=true;view.stopLoading();root.removeView(view);view.clearHistory();view.destroy();
        }
    }
    private void hideFull(){
        if(full==null)return;
        root.removeView(full);full=null;
        WebChromeClient.CustomViewCallback cb=fullCallback;fullCallback=null;cb.onCustomViewHidden();
    }
    private void goBack(){
        if(full!=null)hideFull();
        else if(ready)emit(data("type","key","value","systemBack"));
        else finish();
    }
    @Override public void onBackPressed(){goBack();}
    @Override public void onPictureInPictureModeChanged(boolean pip,Configuration config){
        super.onPictureInPictureModeChanged(pip,config);
        ui.removeCallbacks(checkPinnedPlayback);
        if(pip&&!mini.isEmpty()){
            setPictureInPictureParams(pipParams());
            // Once, after the system's resize and focus changes have settled.
            ui.postDelayed(checkPinnedPlayback,600);
        }else if(!pip){
            boolean adjust=actionPage.equals("levels");
            restorePlayer();
            if(adjust)showVolume(false);
        }
        layoutTabs();
        root.requestApplyInsets();
    }
    private final BroadcastReceiver playerActions=new BroadcastReceiver(){
        @Override public void onReceive(Context context,Intent intent){
            String command=intent.getStringExtra("action");
            if(!isInPictureInPictureMode()||mini.isEmpty()||command==null)return;
            switch(command){
                case "prev":case "resume":case "pause":case "next":
                    ui.removeCallbacks(checkPinnedPlayback);
                    ui.removeCallbacks(checkNextPlayback);
                    if(command.equals("next")||command.equals("prev")){
                        ui.postDelayed(checkNextPlayback,700);
                        ui.postDelayed(checkNextPlayback,2200);
                    }
                    controlMedia(command);break;
                case "levels":case "tracks":setActionPage(command);break;
                case "return":setActionPage("");break;
                case "down":case "up":
                    if(actionPage.equals("levels"))changeVolume(playerVolume+(command.equals("up")?5:-5));
                    break;
            }
        }
    };
    private RemoteAction pipAction(int icon,String label,String action,int id){
        Intent intent=new Intent(getPackageName()+".PLAYER").setPackage(getPackageName()).putExtra("action",action);
        PendingIntent callback=PendingIntent.getBroadcast(this,id,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        return new RemoteAction(Icon.createWithResource(this,icon),label,label,callback);
    }
    private PictureInPictureParams pipParams(){
        RemoteAction back=pipAction(android.R.drawable.ic_menu_revert,"Back to playback","return",4);
        List<RemoteAction> actions;
        if(actionPage.equals("levels"))actions=Arrays.asList(
            pipAction(R.drawable.less,"Volume down","down",5),back,pipAction(R.drawable.more,"Volume up","up",6));
        else if(actionPage.equals("tracks"))actions=Arrays.asList(
            pipAction(android.R.drawable.ic_media_previous,"Previous or back 10 seconds","prev",1),back,
            pipAction(android.R.drawable.ic_lock_silent_mode_off,"Player volume","levels",7));
        else actions=Arrays.asList(
            pipAction(android.R.drawable.ic_menu_more,"More controls, previous and volume","tracks",8),
            pipAction(playing?android.R.drawable.ic_media_pause:android.R.drawable.ic_media_play,playing?"Pause":"Play",playing?"pause":"resume",playing?2:9),
            pipAction(android.R.drawable.ic_media_next,"Next video or track","next",3));
        PictureInPictureParams.Builder params=new PictureInPictureParams.Builder().setAspectRatio(aspect).setActions(actions);
        if(Build.VERSION.SDK_INT>=31)params.setSeamlessResizeEnabled(!mini.equals("music"));
        return params.build();
    }
    private void setActionPage(String page){
        ui.removeCallbacks(exitControls);
        if(mini.equals("music")&&!actionPage.equals(page))emit(data("type","pipPanel","value",page));
        actionPage=page;
        updatePauseLabel();
        if(volumePanel!=null){root.removeView(volumePanel);volumePanel=null;levelBar=null;levelText=null;}
        if(!mini.isEmpty()&&isInPictureInPictureMode()){
            setPictureInPictureParams(pipParams());
            if(page.equals("levels"))showVolume(true);
            if(!page.isEmpty())ui.postDelayed(exitControls,12000);
        }
    }
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    // The system owns touch while pinned. Its +/- actions and the expanded
    // touch slider operate on the same media element, never the device volume.
    private void showVolume(boolean pinned){
        volumePanel=new LinearLayout(this);
        volumePanel.setGravity(Gravity.CENTER_VERTICAL);
        volumePanel.setBackgroundColor(0xf51c1b2b);
        // Leave room for Android's settings and close controls at the top corners.
        volumePanel.setPadding(dp(pinned?44:8),0,dp(pinned?46:8),0);
        levelText=new TextView(this);
        levelText.setTextColor(0xff81f5d4);
        levelText.setTextSize(14);
        levelText.setText(playerVolume+"%");
        levelBar=new SeekBar(this);
        levelBar.setMax(100);
        levelBar.setProgress(playerVolume);
        levelBar.setContentDescription("Player volume");
        android.content.res.ColorStateList tint=android.content.res.ColorStateList.valueOf(0xff81f5d4);
        levelBar.setProgressTintList(tint);levelBar.setThumbTintList(tint);
        levelBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onProgressChanged(SeekBar bar,int value,boolean user){if(user)changeVolume(value);}
            public void onStartTrackingTouch(SeekBar bar){ui.removeCallbacks(exitControls);}
            public void onStopTrackingTouch(SeekBar bar){ui.postDelayed(exitControls,12000);}
        });
        volumePanel.addView(levelBar,new LinearLayout.LayoutParams(0,-1,1));
        volumePanel.addView(levelText);
        if(!pinned){
            Button done=new Button(this,null,android.R.attr.borderlessButtonStyle);
            done.setText("Done");done.setTextColor(Color.WHITE);done.setOnClickListener(v->setActionPage(""));
            volumePanel.addView(done);
            ui.postDelayed(exitControls,12000);
        }
        root.addView(volumePanel,new FrameLayout.LayoutParams(-1,dp(pinned?38:56),pinned?Gravity.TOP:Gravity.BOTTOM));
    }
    private void changeVolume(int value){
        Tab t=tabs.get(selected);
        if(t==null||t.dead||volumePanel==null)return;
        boolean unmuting=playerVolume==0&&value>0&&playing;
        playerVolume=Math.max(0,Math.min(100,value));
        levelBar.setProgress(playerVolume);levelText.setText(playerVolume+"%");
        String command="window.__onePlayer?.('volume',"+(playerVolume/100.0)+",true)";
        if(unmuting)t.playFromControl(command,null);
        else t.view.evaluateJavascript(command,null);
        ui.removeCallbacks(exitControls);ui.postDelayed(exitControls,12000);
    }
    private void restorePlayer(){
        ui.removeCallbacks(checkPinnedPlayback);
        ui.removeCallbacks(checkNextPlayback);
        if(mini.isEmpty())return;
        setActionPage("");
        Tab t=tabs.get(selected);
        if(t!=null&&!t.dead){
            t.restoreGesture();
            t.view.evaluateJavascript("window.__onePlayer?.('restore',"+autoPip+")",null);
        }
        if(videoFrame!=null&&t!=null&&!t.dead){
            t.view.setClipBounds(null);
            t.view.setScaleX(1);t.view.setScaleY(1);
            t.view.setTranslationX(0);t.view.setTranslationY(0);
        }
        videoFrame=null;
        mini="";
        sourceWidth=sourceHeight=0;
        emit(data("type","mini","mode",""));
        layoutTabs();
    }
    private boolean canAutoPip(Tab t){
        return autoPip>0&&pipSupported&&mini.isEmpty()&&!disposed&&!exiting&&!busy&&!networkLocked&&
            !menuOverlay&&volumePanel==null&&full==null&&hasWindowFocus()&&!isInPictureInPictureMode()&&
            t!=null&&selected==t.id&&!t.dead&&!t.failed&&!t.loading;
    }
    private void controlMedia(String request){
        boolean automatic=request.equals("autopip");
        String action=automatic?"pip":request;
        Tab t=tabs.get(selected);
        boolean start=action.equals("pip")||action.equals("music");
        if(start&&!pipSupported){
            note("Picture-in-picture is unavailable on this device.");return;
        }
        if(t==null||t.dead||(!start&&mini.isEmpty()))return;
        polling=true;
        int token=autoPip,revision=t.revision;
        String command="window.__onePlayer?.("+JSONObject.quote(request)+","+(automatic?Integer.toString(token):"null")+",true)";
        ValueCallback<String> result=raw->{
            polling=false;
            if(disposed||t.dead||revision!=t.revision)return;
            if(automatic){
                if(raw==null||"null".equals(raw))return;
                if(!canAutoPip(t)||token!=autoPip||raw.length()>105000){
                    if(mini.isEmpty())t.view.evaluateJavascript("window.__onePlayer?.('cancelAuto')",null);
                    return;
                }
            }
            if(selected!=t.id||(!start&&mini.isEmpty())||(start&&!mini.isEmpty()))return;
            try{
                if(raw==null||raw.length()>105000||"null".equals(raw)){
                    if(start)note(action.equals("pip")?"Start a video on this page first.":"Start audio or video on this page first.");
                    return;
                }
                JSONObject info=new JSONObject(raw);
                if(action.equals("next")&&info.optBoolean("noNext"))note("No next item available");
                playerVolume=info.optBoolean("muted")?0:(int)Math.round(info.optDouble("volume",1)*100);
                if(volumePanel!=null){levelBar.setProgress(playerVolume);levelText.setText(playerVolume+"%");}
                boolean wasPlaying=playing,neededTap=needsTap;
                playing=info.optBoolean("playing");
                needsTap=info.optBoolean("needsTap");
                if(start){
                    setActionPage("");
                    mini=action;
                    sourceWidth=t.view.getWidth();sourceHeight=t.view.getHeight();
                    videoFrame=action.equals("pip")?readVideoFrame(info.optJSONArray("frame")):null;
                    double ratio=action.equals("music")?2.36:Math.min(2.36,Math.max(.45,info.optDouble("aspect",16.0/9)));
                    aspect=new Rational((int)Math.round(ratio*1000),1000);
                    emit(data("type","mini","mode",mini,"info",info));
                    layoutTabs();
                    if(!enterPictureInPictureMode(pipParams())){
                        restorePlayer();note("Enable picture-in-picture for One Browser.");
                    }
                }else{
                    if(playing!=wasPlaying||neededTap!=needsTap){
                        updatePauseLabel();
                        if(isInPictureInPictureMode())setPictureInPictureParams(pipParams());
                    }
                    if(mini.equals("music"))emit(data("type","media","info",info));
                }
            }catch(JSONException|IllegalArgumentException|IllegalStateException ex){
                restorePlayer();note("Picture-in-picture is unavailable.");
            }
        };
        if(action.equals("pause"))t.restoreGesture();
        if(action.equals("next")||action.equals("prev")||action.equals("afterTrack"))t.playFromControl(command,result,true);
        else if(action.equals("resume"))t.playFromControl(command,result);
        else t.view.evaluateJavascript(command,result);
    }
    private void sendExtensions(){
        JSONArray items=new JSONArray();
        for(ContentExtension ext:extensions)items.put(data("id",ext.id,"name",ext.name));
        emit(data("type","extensions","items",items));
    }
    private boolean capturing;
    private static final int SAVE_PICTURE=74;
    private Tab pendingCapture;
    private int captureRevision;
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] results){
        super.onRequestPermissionsResult(code,names,results);
        if(code!=SAVE_PICTURE)return;
        Tab t=pendingCapture;pendingCapture=null;
        if(results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED){
            if(t!=null&&t.revision==captureRevision)capture(t);
        }else note("Grant storage access to save screenshots on this Android version.");
    }
    private void capture(Tab t){
        if(capturing||t==null||t.dead||t.failed||selected!=t.id||!t.view.isShown()||
            !mini.isEmpty()||menuOverlay||volumePanel!=null||full!=null)return;
        if(Build.VERSION.SDK_INT<29&&checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE)!=PackageManager.PERMISSION_GRANTED){
            pendingCapture=t;captureRevision=t.revision;
            requestPermissions(new String[]{android.Manifest.permission.WRITE_EXTERNAL_STORAGE},SAVE_PICTURE);
            return;
        }
        int[] xy=new int[2];t.view.getLocationInWindow(xy);
        Rect frame=new Rect(xy[0],xy[1],xy[0]+t.view.getWidth(),xy[1]+t.view.getHeight());
        int revision=t.revision;
        capturing=true;
        try{
            Bitmap image=Bitmap.createBitmap(frame.width(),frame.height(),Bitmap.Config.ARGB_8888);
            PixelCopy.request(getWindow(),frame,image,status->{
                if(status!=PixelCopy.SUCCESS||disposed||t.dead||selected!=t.id||revision!=t.revision||menuOverlay||!t.view.isShown()){
                    image.recycle();capturing=false;
                    if(!disposed)note("Screenshot unavailable. Try again on the page.");
                    return;
                }
                worker.execute(()->{
                    boolean saved=saveImage(image);
                    image.recycle();
                    ui.post(()->{capturing=false;if(!disposed)note(saved?"Screenshot saved in Pictures / One Browser":"Could not save screenshot.");});
                });
            },ui);
        }catch(IllegalArgumentException|OutOfMemoryError ex){capturing=false;note("Screenshot unavailable.");}
    }
    private boolean saveImage(Bitmap image){
        ContentResolver resolver=getContentResolver();
        ContentValues values=new ContentValues();
        String name="OneBrowser-"+System.currentTimeMillis()+".png";
        values.put(MediaStore.Images.Media.DISPLAY_NAME,name);
        values.put(MediaStore.Images.Media.MIME_TYPE,"image/png");
        Uri target=null;
        try{
            if(Build.VERSION.SDK_INT>=29){
                values.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/One Browser");
                values.put(MediaStore.Images.Media.IS_PENDING,1);
            }else{
                File dir=new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES),"One Browser");
                if(!dir.isDirectory()&&!dir.mkdirs())return false;
                values.put(MediaStore.Images.Media.DATA,new File(dir,name).getAbsolutePath());
            }
            target=resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);
            if(target==null)return false;
            try(OutputStream out=resolver.openOutputStream(target)){
                if(out==null||!image.compress(Bitmap.CompressFormat.PNG,100,out))throw new IOException();
            }
            if(Build.VERSION.SDK_INT>=29){
                values.clear();values.put(MediaStore.Images.Media.IS_PENDING,0);
                if(resolver.update(target,values,null,null)<1)throw new IOException();
            }
            return true;
        }catch(IOException|RuntimeException ex){
            if(target!=null)try{resolver.delete(target,null,null);}catch(RuntimeException ignored){}
            return false;
        }
    }
    @Override protected void onActivityResult(int request,int result,Intent intent){
        super.onActivityResult(request,result,intent);
        if(request==OpenVpn.PICK){
            if(result==RESULT_OK&&intent!=null)openVpn.read(intent.getData(),()->emit(data("type","openVpnPrepared")));
            return;
        }
        if(request==VpnAccess.CONSENT){
            vpn.consent(result==RESULT_OK);
            profileResult(result==RESULT_OK?"":"VPN authorization was declined.");
            return;
        }
        if(request!=12||result!=RESULT_OK||intent==null||intent.getData()==null)return;
        Uri file=intent.getData();
        if(!"content".equals(file.getScheme()))return;
        worker.execute(()->{
            try{
                ContentExtension ext=new ContentExtension(getContentResolver().openInputStream(file));
                ui.post(()->{
                    if(disposed||busy)return;
                    extensions.add(ext);sendExtensions();note("Extension loaded. Reload pages to apply.");
                });
            }catch(Exception err){ui.post(()->note("Use a ZIP with a Manifest V3 content script and manifest.json at the root."));}
        });
    }
    private void dispatch(JSONObject msg)throws Exception{
        String op=msg.getString("op");
        int id=msg.optInt("id");
        Tab t=tabs.get(id);
        if(busy||exiting)return;
        if(networkLocked&&("visit".equals(op)||"wipe".equals(op)||"install".equals(op)))return;
        switch(op){
            case "ready":
                ready=true;
                String start=getIntent().getDataString();
                if(start==null||!Policy.web(Uri.parse(start)))start="";
                emit(data("type","init","mobile",true,"vpnReady",vpn.ready(),"prefs",prefs.getString("ui",""),"url",start));
                counter.run();break;
            case "setupVpn":vpn.setup(this::profileResult);break;
            case "setupOpenVpn":openVpn.choose();break;
            case "forgetVpn":vpn.forget(this::profileResult);break;
            case "wifiSettings":startActivity(new Intent(android.provider.Settings.ACTION_WIFI_SETTINGS));break;
            case "network":
                networkLocked=true;
                openVpn.stop();
                checkingVpn=msg.optBoolean("vpn");
                if(msg.optBoolean("openvpn")){
                    checkingVpn=false;busy=true;
                    destroyPages();
                    openVpn.connect(address->clearSession(address,false,true),error->networkResult(error,""));
                    break;
                }
                clearSession(msg.optString("proxy"),false,msg.optBoolean("verify"));break;
            case "networkReady":networkLocked=false;break;
            case "prefs":prefs.edit().putString("ui",msg.getString("value")).apply();break;
            case "skipOptions":
                int mask=msg.getInt("mask");
                if(mask>=0&&mask<=7&&mask!=skipMask){
                    skipMask=mask;
                    for(int i=0;i<tabs.size();i++){
                        Tab page=tabs.valueAt(i);
                        page.configureScripts();
                        page.view.evaluateJavascript("window.__oneSkipConfig?.("+mask+")",null);
                    }
                }
                break;
            case "show":
                if(!mini.isEmpty())break;
                autoPip=msg.optInt("autoPip");
                if(selected!=id){hideFull();setActionPage("");}
                menuOverlay=msg.optBoolean("menuOverlay");
                selected=id;top=msg.getInt("top");layoutTabs();break;
            case "visit":
                String url=msg.getString("url");
                Uri uri=Uri.parse(url);
                if(id<=0||!Policy.web(uri))return;
                if(t==null)t=new Tab(id);
                if(policy.block(uri)){blocked.incrementAndGet();t.fail("This address is on the ad and tracker blocklist.");break;}
                t.open(url,true);break;
            case "dispose":if(t!=null){hideFull();tabs.remove(id);t.destroy();}break;
            case "checkVideo":if(t!=null)t.checkVideo(msg.getString("url"));break;
            case "back":if(t!=null&&t.view.canGoBack()){t.cancelRetry();t.view.goBack();}break;
            case "forward":if(t!=null&&t.view.canGoForward()){t.cancelRetry();t.view.goForward();}break;
            case "reload":if(t!=null){t.cancelRetry();t.view.reload();}break;
            case "stop":if(t!=null){t.cancelRetry();t.view.stopLoading();t.loading=false;t.update();}break;
            case "reader":if(t!=null)t.view.evaluateJavascript(reader,s->{if("\"empty\"".equals(s))note("No readable article found.");});break;
            case "capture":capture(t);break;
            case "pip":case "music":controlMedia(op);break;
            case "extensions":sendExtensions();break;
            case "install":
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/zip"),12);
                break;
            case "removeExtension":
                extensions.removeIf(ext->ext.id.equals(msg.optString("value")));sendExtensions();note("Reload pages to apply.");break;
            case "wipe":clearSession(openVpn.running()?proxy:msg.optString("proxy"),false);break;
            case "quit":clearSession("",true);break;
        }
    }
    private void destroyPages(){
        hideFull();
        for(int i=0;i<tabs.size();i++)tabs.valueAt(i).destroy();
        tabs.clear();extensions.clear();selected=0;
    }
    private void purge(Runnable done){
        shell.clearCache(true);
        shell.clearFormData();
        WebViewDatabase db=WebViewDatabase.getInstance(this);
        db.clearHttpAuthUsernamePassword();
        GeolocationPermissions.getInstance().clearAll();
        CookieManager cookies=CookieManager.getInstance();
        cookies.removeAllCookies(ok->{
            cookies.flush();
            if(WebViewFeature.isFeatureSupported(WebViewFeature.DELETE_BROWSING_DATA))
                WebStorageCompat.deleteBrowsingData(WebStorage.getInstance(),done);
            else {WebStorage.getInstance().deleteAllData();done.run();}
        });
    }
    private void profileResult(String error){
        emit(data("type","vpnProfile","ready",vpn.ready(),"error",error));
    }
    private void networkResult(String error,String tag){
        if(openVpn.running()&&(!error.isEmpty()||tag.isEmpty()||!openVpn.alive())){
            openVpn.stop();
            if(error.isEmpty())error="OpenVPN exit check failed. Reconnect or use system settings.";
        }
        if(probe!=null){probe.stopLoading();probe.destroy();probe=null;}
        busy=false;
        emit(data("type","networkResult","error",error,"tag",tag));
    }
    private void awaitVpn(int remaining){
        if(disposed||!busy)return;
        try{
            if(vpn.connected()){checkExit();return;}
            if(remaining>0){ui.postDelayed(()->awaitVpn(remaining-1),500);return;}
        }catch(RuntimeException ignored){}
        networkResult("VPN did not connect. Check your provider settings.","");
    }
    private void checkExit(){
        final String address="https://api.ipify.org/";
        WebView check=probe=new WebView(this);
        restrict(check);
        check.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest request){return true;}
            @Override public void onReceivedError(WebView v,WebResourceRequest request,WebResourceError error){
                if(request.isForMainFrame()&&probe==v)networkResult("IP check failed. Check your connection.","");
            }
            @Override public void onReceivedHttpError(WebView v,WebResourceRequest request,WebResourceResponse response){
                if(request.isForMainFrame()&&probe==v)networkResult("IP check unavailable.","");
            }
            @Override public void onPageFinished(WebView v,String url){
                if(probe!=v||!address.equals(url)||!address.equals(v.getUrl()))return;
                v.evaluateJavascript("document.body.innerText.trim().slice(0,64)",raw->{
                    if(probe!=v)return;
                    String tag="";
                    try{
                        String ip=(String)new JSONTokener(raw).nextValue();
                        if(android.util.Patterns.IP_ADDRESS.matcher(ip).matches()&&ip.indexOf(':')<0&&
                           (!checkingVpn||vpn.connected())){
                            byte[] digest=java.security.MessageDigest.getInstance("SHA-256")
                                .digest(ip.getBytes(java.nio.charset.StandardCharsets.US_ASCII));
                            StringBuilder result=new StringBuilder();
                            for(byte b:digest)result.append(String.format(Locale.ROOT,"%02x",b&255));
                            tag=result.toString();
                        }
                    }catch(Exception ignored){}
                    networkResult("",tag);
                });
            }
        });
        ui.postDelayed(()->{if(!disposed&&probe==check)networkResult("IP check timed out.","");},12000);
        check.loadUrl(address);
    }
    private void clearSession(String next,boolean quit){clearSession(next,quit,false);}
    private void clearSession(String next,boolean quit,boolean verify){
        if(!next.isEmpty()&&!next.matches("(?i)https?://[a-z0-9][a-z0-9._-]*:[0-9]{1,5}")){note("Invalid proxy");return;}
        busy=true;exiting=quit;
        destroyPages();
        purge(()->{
            if(disposed)return;
            blocked.set(0);lastBlocked=0;
            Runnable finishChange=()->{
                proxy=next;
                if(quit){busy=false;finishAndRemoveTask();return;}
                if(!networkLocked){busy=false;emit(data("type","clean"));return;}
                try{
                    vpn.stop();
                    if(checkingVpn){vpn.start();awaitVpn(40);}
                    else if(verify)checkExit();
                    else networkResult("","");
                }catch(RuntimeException err){networkResult("Unable to switch VPN. Check your Android VPN profile and permissions.","");}
            };
            if(next.equals(proxy)){finishChange.run();return;}
            if(!WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)){
                busy=false;
                if(networkLocked)networkResult("Update Android System WebView to use a proxy.","");
                else emit(data("type","clean","error","Update Android System WebView to use a proxy."));return;
            }
            try{
                ProxyController p=ProxyController.getInstance();
                if(next.isEmpty())p.clearProxyOverride(ui::post,finishChange);
                else{
                    ProxyConfig.Builder builder=new ProxyConfig.Builder().addProxyRule(next);
                    if(openVpn.running())builder.removeImplicitRules();
                    p.setProxyOverride(builder.build(),ui::post,finishChange);
                }
            }catch(IllegalArgumentException err){
                busy=false;
                if(networkLocked)networkResult("Invalid proxy. Check the address and retry.","");
                else emit(data("type","clean","error","Invalid route. Previous proxy unchanged."));
            }
        });
    }
    @Override protected void onDestroy(){
        disposed=true;
        if(openVpn!=null)openVpn.close();
        ui.removeCallbacks(checkNextPlayback);
        try{vpn.stop();}catch(RuntimeException ignored){}
        if(probe!=null){probe.destroy();probe=null;}
        ui.removeCallbacks(exitControls);
        ui.removeCallbacks(checkPinnedPlayback);
        unregisterReceiver(playerActions);
        ui.removeCallbacks(counter);
        worker.shutdownNow();
        destroyPages();
        ServiceWorkerController.getInstance().setServiceWorkerClient(null);
        if(!exiting){
            purge(()->{});
            if(!proxy.isEmpty()&&WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE))
                ProxyController.getInstance().clearProxyOverride(ui::post,()->{});
        }
        root.removeView(shell);shell.destroy();super.onDestroy();
    }
}
