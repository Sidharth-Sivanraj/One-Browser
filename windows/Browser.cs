using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Runtime.InteropServices;

namespace OneBrowser {
    sealed partial class Browser : Form {
        static readonly string Assets=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"assets");
        #if TEST
        static readonly string DataRoot=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"test-profile");
        #else
        static readonly string DataRoot=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"OneBrowser");
        #endif
        static readonly string Prefs=Path.Combine(DataRoot,"preferences.json");
        static readonly string Sessions=Path.Combine(DataRoot,"sessions");
        readonly string session=Path.Combine(Sessions,Guid.NewGuid().ToString("N"));
        readonly JavaScriptSerializer json=new JavaScriptSerializer();
        readonly Dictionary<int,Tab> tabs=new Dictionary<int,Tab>();
        readonly WebView2 shell=NewView();
        readonly Timer counter=new Timer{Interval=400};
        Policy policy;
        string shield,reader,proxy="",startUrl="";
        int skipMask=7;
        string PageScript=>shield.Replace("/*oneSkipMask*/7",skipMask.ToString());
        int top=96,selected,blocked,shownBlocked,epoch;
        bool busy,closing,allowClose,fullscreen,ready;
        string mini="";
        bool polling;
        int ticks,autoPip;
        double scale=1;
        Rectangle normal;
        FormWindowState normalState;
        Task<CoreWebView2Environment> contentEnv;
        Tab extensionHost;
        FileStream lease;
        static WebView2 NewView()=>new WebView2 { DefaultBackgroundColor=Color.FromArgb(21,21,31),AllowExternalDrop=false };
        sealed class Tab {
            public int Id;
            public WebView2 View=NewView();
            public CoreWebView2 Core=>View.CoreWebView2;
            public Task Setup;
            public string Url="",AllowUrl="";
            public bool ByHistory,Loading,Dead;
            public ulong Navigation;
            public int Revision;
            public string InitialGet;
            public string ScriptId;
        }
        [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
        [STAThread] static void Main(string[] args) {
            SetProcessDpiAwarenessContext(new IntPtr(-4));
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using(var form=new Browser()) {
                if(args.Length>0 && Policy.Web(args[0],out var _)) form.startUrl=args[0];
                Application.Run(form);
                form.lease?.Dispose();
                // WebView2 child processes can retain file handles briefly after disposal.
                for(int i=0;i<24 && Directory.Exists(form.session);i++){
                    System.Threading.Thread.Sleep(125);
                    TryDelete(form.session);
                }
            }
        }
        static void TryDelete(string path) {
            try {
                if (Directory.Exists(path) && (File.GetAttributes(path)&FileAttributes.ReparsePoint)==0)
                    Directory.Delete(path,true);
            } catch(IOException) {} catch(UnauthorizedAccessException) {}
        }
        static void RemoveStale() {
            foreach(var dir in Directory.EnumerateDirectories(Sessions)) {
                if(!Guid.TryParseExact(Path.GetFileName(dir),"N",out var _))continue;
                try {
                    if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)continue;
                    using(File.Open(Path.Combine(dir,"lock"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None)) {}
                    TryDelete(dir);
                } catch(IOException) {} catch(UnauthorizedAccessException) {}
            }
        }
        Browser() {
            Text="One Browser";
            Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            BackColor=Color.FromArgb(21,21,31);
            StartPosition=FormStartPosition.CenterScreen;
            FormBorderStyle=FormBorderStyle.None;
            var work=Screen.PrimaryScreen.WorkingArea;
            Size=new Size(Math.Min(1350,work.Width-36),Math.Min(870,work.Height-40));
            MinimumSize=new Size(440,310);
            Controls.Add(shell);
            Shown+=async (s,e)=>await Start();
            Resize+=(s,e)=>LayoutViews();
            FormClosing+=OnClosing;
            counter.Tick+=(s,e)=>{
                CheckTunnel();
                if (blocked!=shownBlocked) Emit(new {type="blocked",value=shownBlocked=blocked});
                if(!polling&&++ticks%2==0&&tabs.TryGetValue(selected,out var current)){
                    if(mini!="")_=ControlMedia(current,"state");
                    else if(CanAutoPip(current))_=ControlMedia(current,"autopip",autoPip);
                }
            };
        }
        int Edge=>WindowState==FormWindowState.Normal&&!fullscreen?(mini=="music"?4:3):0;
        Size lastMusic,lastVideo;
        const double MusicAspect=434.0/98;
        [StructLayout(LayoutKind.Sequential)]
        struct ResizeRect { public int Left,Top,Right,Bottom; }
        void SizeMusic(ref ResizeRect r,int edge){
            // Size from the side being dragged. Keep the opposite side anchored.
            int border=Edge*2;
            int width=(edge==3||edge==6)?(int)Math.Round((r.Bottom-r.Top-border)*MusicAspect)+border:r.Right-r.Left;
            width=Math.Max(MinimumSize.Width,Math.Min(MaximumSize.Width,width));
            int height=(int)Math.Round((width-border)/MusicAspect)+border;
            if(edge==1||edge==4||edge==7)r.Left=r.Right-width;else r.Right=r.Left+width;
            if(edge>=3&&edge<=5)r.Top=r.Bottom-height;else r.Bottom=r.Top+height;
        }
        void FitMusic(){
            if(shell.CoreWebView2==null||ClientSize.Width<12)return;
            double zoom=Math.Max(.5,Math.Min(3,(ClientSize.Width-2*Edge)/(434*scale)));
            if(Math.Abs(shell.ZoomFactor-zoom)>.001)shell.ZoomFactor=zoom;
            int d=Math.Min(Height,(int)Math.Round(48*scale*zoom));
            using(var path=new System.Drawing.Drawing2D.GraphicsPath()){
                path.AddArc(0,0,d,d,180,90);path.AddArc(Width-d,0,d,d,270,90);
                path.AddArc(Width-d,Height-d,d,d,0,90);path.AddArc(0,Height-d,d,d,90,90);
                path.CloseFigure();Region=new Region(path);
            }
        }
        protected override void WndProc(ref Message m) {
            if(m.Msg==0x214&&mini=="music"){
                var r=Marshal.PtrToStructure<ResizeRect>(m.LParam);
                SizeMusic(ref r,(int)m.WParam);
                Marshal.StructureToPtr(r,m.LParam,false);
                m.Result=new IntPtr(1);return;
            }
            if(m.Msg==0x84 && Edge>0) {
                var p=PointToClient(new Point((int)m.LParam));
                int x=p.X<Edge?-1:p.X>=Width-Edge?1:0, y=p.Y<Edge?-1:p.Y>=Height-Edge?1:0;
                if(x!=0||y!=0){
                    m.Result=(IntPtr)(y<0?(x<0?13:x>0?14:12):y>0?(x<0?16:x>0?17:15):x<0?10:11);
                    return;
                }
            }
            if(m.Msg==0xA3 && (int)m.WParam==2){MaximizeOrRestore();return;}
            base.WndProc(ref m);
        }
        void LayoutViews() {
            if(shell==null || IsDisposed || WindowState==FormWindowState.Minimized)return;
            int pad=Edge;
            shell.Bounds=Rectangle.Inflate(ClientRectangle,-pad,-pad);
            foreach(var t in tabs.Values) {
                if(t.Dead)continue;
                int h=fullscreen||mini!=""?0:top;
                int controls=mini=="pip"?(int)Math.Round(48*scale):0;
                if(mini!="music")t.View.Bounds=new Rectangle(pad,h+pad,Math.Max(1,ClientSize.Width-2*pad),Math.Max(1,ClientSize.Height-h-2*pad-controls));
                t.View.Visible=t.Id==selected;
                if(t.View.Visible&&mini!="music")t.View.BringToFront();
            }
            if(mini=="music"){FitMusic();shell.BringToFront();}
        }
        async Task Start(){
            try {
                #if TEST
                File.WriteAllText(TestPath("results.log"),"Starting\n");
                Application.ThreadException+=(s,e)=>Log(e.Exception.ToString());
                #endif
                Directory.CreateDirectory(Sessions);
                RemoveStale();
                Directory.CreateDirectory(session);
                lease=File.Open(Path.Combine(session,"lock"),FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None);
                var filters=Task.Run(()=>new Policy(Assets));
                shield=Asset("filter.js");reader=Asset("reader.js");
                var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(session,"ui"));
                await shell.EnsureCoreWebView2Async(env);
                var c=shell.CoreWebView2;
                #if TEST
                Log("Shell created");
                c.NavigationStarting+=(s,e)=>Log("navigation "+e.Uri.Substring(0,Math.Min(e.Uri.Length,60)));
                c.NavigationCompleted+=async (s,e)=>Log("navigation finished "+e.IsSuccess+" "+await c.ExecuteScriptAsync("[document.title,typeof receive,document.body.innerText.slice(0,80)]"));
                #endif
                LockDown(c,true);
                c.Settings.IsNonClientRegionSupportEnabled=true;
                c.Settings.IsZoomControlEnabled=false;
                c.Settings.AreDefaultContextMenusEnabled=false;
                c.NewWindowRequested+=(s,e)=>e.Handled=true;
                bool loadingShell=true;
                c.NavigationStarting+=(s,e)=>{
                    e.Cancel=!loadingShell;
                    loadingShell=false;
                };
                c.WebMessageReceived+=(s,e)=>{
                    if(!loadingShell && e.Source=="about:blank"){
                        string raw=e.TryGetWebMessageAsString();
                        BeginInvoke((Action)(()=>HandleMessage(raw)));
                    }
                };
                policy=await filters;
                LayoutViews();
                c.NavigateToString(Asset("shell.html"));
                counter.Start();
            } catch(Exception ex) {
                #if TEST
                Log(ex.ToString());
                #else
                MessageBox.Show("One Browser could not start. Check the WebView2 Runtime and the assets folder.\n"+ex.Message,Text);
                #endif
                allowClose=true;Close();
            }
        }
        static string Asset(string f)=>File.ReadAllText(Path.Combine(Assets,f));
        static void LockDown(CoreWebView2 c,bool ui){
            var s=c.Settings;
            s.IsWebMessageEnabled=ui;
            s.AreHostObjectsAllowed=false;
            s.AreDevToolsEnabled=false;
            s.AreDefaultScriptDialogsEnabled=false;
            s.IsGeneralAutofillEnabled=false;
            s.IsPasswordAutosaveEnabled=false;
            s.AreBrowserAcceleratorKeysEnabled=false;
            s.IsStatusBarEnabled=false;
            c.PermissionRequested+=(o,e)=>e.State=CoreWebView2PermissionState.Deny;
            c.LaunchingExternalUriScheme+=(o,e)=>e.Cancel=true;
            c.DownloadStarting+=(o,e)=>e.Cancel=true;
        }
        void Emit(object message) {
            if(ready&&!closing&&!shell.IsDisposed) _=shell.CoreWebView2.ExecuteScriptAsync("receive("+json.Serialize(message)+")");
        }
        void Note(string value)=>Emit(new {type="note",value});
        void UpdateTab(Tab t){
            if(t.Dead||t.Id==0||t.Url==""||busy||closing||t.Core==null)return;
            var c=t.Core;
            Emit(new {type="page",id=t.Id,url=t.Url,title=c.DocumentTitle,back=c.CanGoBack,forward=c.CanGoForward,loading=t.Loading});
        }
        void Fail(Tab t,string value) {
            if(t.Dead || t.Id==0)return;
            t.Loading=false;
            Emit(new {type="fail",id=t.Id,value});
        }
        async Task CheckVideo(Tab t,string url){
            int revision=t.Revision;
            ulong navigation=t.Navigation;
            bool current()=>!closing&&!busy&&!networkLocked&&!t.Dead&&t.Id==selected&&
                mini==""&&!fullscreen&&revision==t.Revision&&navigation==t.Navigation&&
                t.Url==url&&t.Core?.Source==url;
            if(!current())return;
            string stalled=await t.Core.ExecuteScriptAsync(Asset("video-check.js"));
            #if TEST
            Log("First video stalled "+stalled);
            #endif
            if(stalled!="true"||!current())return;
            t.InitialGet=null;t.Revision++;t.ByHistory=true;
            t.Core.Reload();
        }
        // Only browser-initiated GETs can be replayed. Never resubmit a site's form.
        async Task CompleteNavigation(Tab t,ulong navigation,bool success,CoreWebView2WebErrorStatus status,int http){
            if(t.Dead||navigation!=t.Navigation||busy||closing)return;
            int revision=t.Revision;
            bool stale()=>t.Dead||t.Navigation!=navigation||revision!=t.Revision||busy||closing;
            bool transient=status==CoreWebView2WebErrorStatus.ConnectionAborted ||
                status==CoreWebView2WebErrorStatus.ConnectionReset || status==CoreWebView2WebErrorStatus.Timeout ||
                status==CoreWebView2WebErrorStatus.CannotConnect || status==CoreWebView2WebErrorStatus.ServerUnreachable ||
                status==CoreWebView2WebErrorStatus.HostNameNotResolved || status==CoreWebView2WebErrorStatus.OperationCanceled;
            if(success){t.Loading=false;UpdateTab(t);}
            if(t.InitialGet!=null && ((!success && transient)||(success&&http==200))){
                await Task.Delay(success?1500:500);
                if(stale()||t.InitialGet==null)return;
                bool retry=!success;
                if(success){
                    try{retry=await t.Core.ExecuteScriptAsync(Asset("empty.js"))=="true";}
                    catch(Exception){return;}
                }
                if(stale()||t.InitialGet==null)return;
                string target=t.InitialGet;
                t.InitialGet=null;
                if(retry){
                    t.AllowUrl=target;
                    t.Core.Navigate(target);
                    return;
                }
            }
            if(stale()||success)return;
            t.Loading=false;UpdateTab(t);
            if(status!=CoreWebView2WebErrorStatus.OperationCanceled)Fail(t,"Could not load this page. Check the address and network. "+status);
        }
        Task<CoreWebView2Environment> EnvironmentForPages(){
            var options=new CoreWebView2EnvironmentOptions {
                AreBrowserExtensionsEnabled=true,EnableTrackingPrevention=true,
                AdditionalBrowserArguments="--disable-background-networking --disable-sync --force-webrtc-ip-handling-policy=disable_non_proxied_udp"+
                    (proxy==""?"":" --proxy-server="+proxy)+
                    (tunnel==null?"":" --proxy-bypass-list=<-loopback> --disable-quic")
            };
            return CoreWebView2Environment.CreateAsync(null,Path.Combine(session,"web"+epoch),options);
        }
        Tab Create(int id){
            var t=new Tab{Id=id};
            if(id==0)extensionHost=t;
            else tabs.Add(id,t);
            t.View.Visible=false;
            Controls.Add(t.View);
            t.Setup=Configure(t);
            LayoutViews();
            return t;
        }
        async Task Configure(Tab t) {
            if(contentEnv==null)contentEnv=EnvironmentForPages();
            var env=await contentEnv;
            if(t.Dead)return;
            await t.View.EnsureCoreWebView2Async(env);
            if(t.Dead)return;
            var c=t.Core;
            LockDown(c,false);
            c.Profile.PreferredTrackingPreventionLevel=CoreWebView2TrackingPreventionLevel.Strict;
            c.NewWindowRequested+=(s,e)=>{e.Handled=true;blocked++;};
            c.BasicAuthenticationRequested+=(s,e)=>e.Cancel=true;
            c.WebResourceRequested+=(s,e)=>{
                if(!Policy.Web(e.Request.Uri,out var uri))return;
                #if TEST
                if((Environment.GetEnvironmentVariable("ONE_CHECK_LOAD")=="1"||Environment.GetEnvironmentVariable("ONE_CHECK_WATCH")=="1")&&
                   (e.ResourceContext==CoreWebView2WebResourceContext.Media||uri.Host.EndsWith(".ttvnw.net")||uri.Host.EndsWith(".googlevideo.com"))){
                    e.Response=env.CreateWebResourceResponse(null,403,"Homepage test","");return;
                }
                #endif
                if(policy.Block(uri)){
                    blocked++;
                    e.Response=env.CreateWebResourceResponse(null,403,"Blocked","Content-Length: 0\r\nCache-Control: no-store");
                } else {
                    e.Request.Headers.SetHeader("DNT","1");
                    e.Request.Headers.SetHeader("Sec-GPC","1");
                }
            };
            // Only HTTP(S) can reach the network filter. Avoid dispatching data and blob URLs to the UI thread.
            foreach(string scheme in new[]{"http://*","https://*"})
                c.AddWebResourceRequestedFilter(scheme,CoreWebView2WebResourceContext.All,CoreWebView2WebResourceRequestSourceKinds.All);
            c.NavigationStarting+=(s,e)=>{
                if(t.Dead){e.Cancel=true;return;}
                #if TEST
                Log("Starting "+e.NavigationId+" "+e.Uri);
                #endif
                bool manual=!e.IsRedirected&&(t.ByHistory||string.Equals(e.Uri,t.AllowUrl,StringComparison.Ordinal));
                t.AllowUrl="";t.ByHistory=false;
                if(!Policy.Web(e.Uri,out var uri)||policy.Block(uri)||
                    (!manual&&(!e.IsUserInitiated||e.IsRedirected)&&!Policy.SameSite(t.Url,uri))){
                    e.Cancel=true;blocked++;t.InitialGet=null;
                    if(c.Source=="about:blank"||string.IsNullOrEmpty(c.Source))Fail(t,"This address or automatic redirect was blocked for privacy.");
                    else {t.Loading=false;t.Url=c.Source;UpdateTab(t);Note("Navigation blocked");}
                    return;
                }
                if(!manual&&!e.IsRedirected&&e.IsUserInitiated)t.InitialGet=null;
                t.Navigation=e.NavigationId;
                if(t.Id==selected&&mini!="")BeginInvoke((Action)RestorePlayer);
                t.Loading=true;t.Url=e.Uri;
                UpdateTab(t);
            };
            c.SourceChanged+=(s,e)=>{if(Policy.Web(c.Source,out var _)){t.Url=c.Source;UpdateTab(t);}};
            c.NavigationCompleted+=async (s,e)=>{
                #if TEST
                Log("Completed "+e.NavigationId+" "+e.WebErrorStatus+" "+e.HttpStatusCode);
                #endif
                await CompleteNavigation(t,e.NavigationId,e.IsSuccess,e.WebErrorStatus,e.HttpStatusCode);
            };
            c.DocumentTitleChanged+=(s,e)=>UpdateTab(t);
            c.HistoryChanged+=(s,e)=>UpdateTab(t);
            c.ContainsFullScreenElementChanged+=(s,e)=>{
                if(mini==""&&t.Id==selected && c.ContainsFullScreenElement!=fullscreen)SetFullScreen(c.ContainsFullScreenElement);
            };
            t.View.KeyDown+=(s,e)=>{
                if(mini!=""){
                    if(e.KeyCode==Keys.Escape){e.Handled=true;BeginInvoke((Action)RestorePlayer);}
                    else if(e.KeyCode==Keys.Space){e.Handled=true;BeginInvoke((Action)(()=>_=ControlMedia(t,"play")));}
                    return;
                }
                string action=null;
                if(e.Control){
                    switch(e.KeyCode){
                        case Keys.L:action="address";break;
                        case Keys.D:action="bookmark";break;
                        case Keys.O:if(e.Shift)action="bookmarks";break;
                        case Keys.T:action="new";break;
                        case Keys.W:action="close";break;
                        case Keys.R:action="reload";break;
                    }
                }
                if(e.KeyCode==Keys.F5)action="reload";
                if(e.KeyCode==Keys.Escape&&fullscreen)SetFullScreen(false);
                if(e.Alt&&e.KeyCode==Keys.Left)action="back";
                if(e.Alt&&e.KeyCode==Keys.Right)action="forward";
                if(action!=null){
                    e.Handled=true;
                    BeginInvoke((Action)(()=>{shell.Focus();Emit(new {type="key",value=action});}));
                }
            };
            t.ScriptId=await c.AddScriptToExecuteOnDocumentCreatedAsync(PageScript);
            if(!t.Dead)LayoutViews();
        }
        async Task ApplySkipOptions(Tab t){
            try{
                await t.Setup;
                if(t.Dead)return;
                string updated=await t.Core.AddScriptToExecuteOnDocumentCreatedAsync(PageScript);
                if(t.Dead)return;
                t.Core.RemoveScriptToExecuteOnDocumentCreated(t.ScriptId);
                t.ScriptId=updated;
                await t.Core.ExecuteScriptAsync("window.__oneSkipConfig?.("+skipMask+")");
            }catch(Exception){if(!t.Dead)Note("Reload this tab to refresh auto-skip settings.");}
        }
        void MaximizeOrRestore(){
            if(mini!=""){RestorePlayer();return;}
            if(fullscreen)SetFullScreen(false);
            MaximizedBounds=Screen.FromControl(this).WorkingArea;
            WindowState=WindowState==FormWindowState.Maximized?FormWindowState.Normal:FormWindowState.Maximized;
            LayoutViews();
        }
        Rectangle fullRestore;
        FormWindowState beforeFull;
        void SetFullScreen(bool enter){
            if(enter==fullscreen)return;
            fullscreen=enter;
            if(enter){
                beforeFull=WindowState;WindowState=FormWindowState.Normal;fullRestore=Bounds;Bounds=Screen.FromControl(this).Bounds;
            }else{Bounds=fullRestore;WindowState=beforeFull;}
            LayoutViews();
        }
        bool savingScreenshot;
        async Task SaveScreenshot(Tab t){
            if(savingScreenshot||t==null||t.Dead||t.Id!=selected||!t.View.Visible||t.Core==null||mini!="")return;
            savingScreenshot=true;
            try{
                var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyPictures),"One Browser");
                #if TEST
                folder=TestPath("shots");
                #endif
                using(var image=new MemoryStream()){
                    var nav=t.Navigation;
                    await t.Core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,image);
                    if(closing||t.Dead||nav!=t.Navigation||selected!=t.Id||image.Length==0)return;
                    Directory.CreateDirectory(folder);
                    string path=Path.Combine(folder,"OneBrowser-"+DateTime.Now.ToString("yyyyMMdd-HHmmss-fff")+".png");
                    using(var file=new FileStream(path,FileMode.CreateNew,FileAccess.Write)){
                        image.Position=0;await image.CopyToAsync(file);
                    }
                }
                Note("Screenshot saved in Pictures / One Browser");
            }catch(Exception){if(!closing)Note("Could not save the screenshot. Check your Pictures folder.");}
            finally{savingScreenshot=false;}
        }
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        bool IsForeground(){
            #if TEST
            if(Environment.GetEnvironmentVariable("ONE_CHECK_PIP")=="1")return true;
            #endif
            return GetForegroundWindow()==Handle;
        }
        bool CanAutoPip(Tab t)=>autoPip>0&&mini==""&&!busy&&!closing&&!fullscreen&&!networkLocked&&
            t.Id>0&&selected==t.Id&&!t.Dead&&!t.Loading&&t.Url!=""&&t.Core!=null&&
            WindowState!=FormWindowState.Minimized&&Visible&&IsForeground();
        async Task ControlMedia(Tab t,string action,double ratio=0){
            if(t==null||t.Dead||t.Core==null||t.Id!=selected||closing)return;
            bool automatic=action=="autopip";
            bool start=automatic||action=="pip"||action=="music";
            if(!start&&mini=="")return;
            try{
                polling=true;
                var nav=t.Navigation;
                string script="window.__onePlayer?.("+json.Serialize(action)+","+json.Serialize(ratio)+")";
                var raw=await t.Core.ExecuteScriptAsync(script);
                if(t.Dead||closing||nav!=t.Navigation)return;
                if(automatic){
                    if(raw=="null")return;
                    if(!CanAutoPip(t)||autoPip!=ratio||raw.Length>105000){
                        if(mini=="")await t.Core.ExecuteScriptAsync("window.__onePlayer?.('cancelAuto')");
                        return;
                    }
                    action="pip";
                }
                if(t.Id!=selected||(!start&&mini==""))return;
                if(raw=="null"||raw.Length>105000){
                    if(start)Note(action=="pip"?"Start a video on this page first.":"Start audio or video on this page first.");
                    else RestorePlayer();
                    return;
                }
                var info=json.Deserialize<Dictionary<string,object>>(raw);
                if(!start){Emit(new {type="media",info});return;}
                if(mini!="")return;
                SetFullScreen(false);
                normalState=WindowState;WindowState=FormWindowState.Normal;normal=Bounds;
                var work=Screen.FromControl(this).WorkingArea;
                scale=DeviceDpi/96.0;
                mini=action;TopMost=true;
                bool music=mini=="music";
                double aspect=Math.Max(.6,Math.Min(2.4,Convert.ToDouble(info["aspect"])));
                var last=music?lastMusic:lastVideo;
                int width=last.IsEmpty?(int)Math.Round((music?434:aspect<1?300:436)*scale)+(music?8:0):last.Width;
                MinimumSize=music?new Size((int)(345*scale)+8,(int)(77*scale)+8):new Size((int)(280*scale),(int)(180*scale));
                MaximumSize=music?new Size((int)(868*scale)+8,(int)(196*scale)+8):Size.Empty;
                width=Math.Max(MinimumSize.Width,Math.Min(width,work.Width-40));
                int height=music?(int)Math.Round((width-8)/MusicAspect)+8:last.IsEmpty?(int)Math.Round(width/aspect+48*scale)+6:last.Height;
                height=Math.Max(MinimumSize.Height,Math.Min(height,work.Height-40));
                Bounds=new Rectangle(work.Right-width-20,work.Bottom-height-20,width,height);
                Emit(new {type="mini",mode=mini,info});LayoutViews();
            }catch(Exception){if(!closing&&!automatic){RestorePlayer();Note("The site did not expose a playable media element.");}}
            finally{polling=false;}
        }
        void RestorePlayer(){
            if(mini=="")return;
            if(tabs.TryGetValue(selected,out var t)&&!t.Dead&&t.Core!=null)
                _=t.Core.ExecuteScriptAsync("window.__onePlayer?.('restore',"+autoPip+")");
            if(mini=="music")lastMusic=Size;else lastVideo=Size;
            mini="";TopMost=false;Region=null;
            shell.ZoomFactor=1;
            MaximumSize=Size.Empty;
            MinimumSize=new Size(440,310);
            Bounds=normal;WindowState=normalState;
            Emit(new {type="mini",mode=""});LayoutViews();
        }
        async Task ManageExtensions(string op,string value){
            var t=extensionHost??Create(0);
            await t.Setup;
            if(t.Dead)return;
            var profile=t.Core.Profile;
            if(op=="install"){
                using(var file=new OpenFileDialog{Title="Choose an unpacked extension manifest",Filter="Extension manifest|manifest.json"}){
                    if(file.ShowDialog(this)==DialogResult.OK){
                        await profile.AddBrowserExtensionAsync(Path.GetDirectoryName(file.FileName));
                    }
                }
            }else if(op=="removeExtension"){
                var ext=(await profile.GetBrowserExtensionsAsync()).FirstOrDefault(x=>x.Id==value);
                if(ext!=null)await ext.RemoveAsync();
            }
            var items=(await profile.GetBrowserExtensionsAsync()).Select(x=>new {id=x.Id,name=x.Name}).ToArray();
            Emit(new {type="extensions",items});
        }
        async void HandleMessage(string raw){
            if(closing||IsDisposed)return;
            try {
                var msg=json.Deserialize<Dictionary<string,object>>(raw);
                string op=(string)msg["op"];
                int id=Convert.ToInt32(msg["id"]);
                string val=msg.ContainsKey("value")?(string)msg["value"]:"";
                tabs.TryGetValue(id,out var t);
                if(busy&&op!="show"&&op!="quit")return;
                if(networkLocked&&(op=="prepare"||op=="visit"||op=="install"||op=="extensions"||op=="wipe"))return;
                switch(op){
                    case "ready":
                        ready=true;
                        Emit(new {type="init",mobile=false,prefs=File.Exists(Prefs)?File.ReadAllText(Prefs):"",url=startUrl});
                        #if TEST
                        await SelfTest();
                        #endif
                        break;
                    case "prefs":File.WriteAllText(Prefs,val);break;
                    case "network":await SwitchNetwork(msg);break;
                    case "networkReady":networkLocked=false;break;
                    case "setupOpenVpn":PrepareOpenVpn();break;
                    case "setupVpn":
                        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("ms-settings:network-vpn"){UseShellExecute=true});
                        break;
                    case "skipOptions":
                        int mask=Convert.ToInt32(msg["mask"]);
                        if(mask>=0 && mask<=7 && mask!=skipMask){
                            skipMask=mask;
                            foreach(var page in tabs.Values.ToArray())_=ApplySkipOptions(page);
                        }
                        break;
                    case "show":
                        if(mini!="")break;
                        autoPip=Convert.ToInt32(msg["autoPip"]);
                        if(selected!=id&&fullscreen)SetFullScreen(false);
                        top=Math.Max(1,Convert.ToInt32(msg["top"]));selected=id;
                        LayoutViews();break;
                    case "prepare":
                        // Initialize the first tab on the home screen without loading any URL.
                        if(t==null&&id>0&&tabs.Count==0){
                            var first=Create(id);
                            try{await first.Setup;}
                            catch(Exception){
                                if(!first.Dead&&first.Revision==0){
                                    Destroy(first);tabs.Remove(id);
                                    if(contentEnv?.IsFaulted==true)contentEnv=null;
                                }
                            }
                        }
                        break;
                    case "visit":
                        string url=(string)msg["url"];
                        if(!Policy.Web(url,out var uri)||id<=0)return;
                        if(t==null)t=Create(id);
                        if(policy.Block(uri)){blocked++;Fail(t,"This address is on the ad and tracker blocklist.");break;}
                        int request=++t.Revision;
                        t.Navigation=0;
                        try{
                            await t.Setup;
                            if(t.Dead||request!=t.Revision)return;
                            t.InitialGet=t.AllowUrl=uri.AbsoluteUri;t.Core.Navigate(t.AllowUrl);
                        }catch(Exception ex){if(!t.Dead)Fail(t,ex.Message);}
                        break;
                    case "dispose": if(t!=null){Destroy(t);tabs.Remove(id);}break;
                    case "checkVideo":if(t!=null)await CheckVideo(t,(string)msg["url"]);break;
                    case "back":case "forward":case "reload":
                        if(t?.Core==null)return;
                        t.InitialGet=null;t.Revision++;t.ByHistory=true;
                        if(op=="back" && t.Core.CanGoBack)t.Core.GoBack();
                        else if(op=="forward" && t.Core.CanGoForward)t.Core.GoForward();
                        else if(op=="reload")t.Core.Reload();
                        else t.ByHistory=false;
                        break;
                    case "stop":if(t!=null){t.InitialGet=null;t.Revision++;t.Navigation=0;t.Core?.Stop();t.Loading=false;UpdateTab(t);}break;
                    case "reader":
                        if(t?.Core!=null&&await t.Core.ExecuteScriptAsync(reader)=="\"empty\"")Note("No readable article found.");
                        break;
                    case "capture":await SaveScreenshot(t);break;
                    case "pip":case "music":await ControlMedia(t,op);break;
                    case "media":await ControlMedia(t,val,msg.ContainsKey("ratio")?Convert.ToDouble(msg["ratio"]):0);break;
                    case "restore":RestorePlayer();break;
                    case "max":MaximizeOrRestore();break;
                    case "min":WindowState=FormWindowState.Minimized;break;
                    case "quit":Close();break;
                    case "wipe":
                        var next=tunnel!=null?proxy:(string)msg["proxy"];
                        if(!Policy.ValidProxy(next)){Note("Invalid proxy");break;}
                        await Clear();proxy=next;Emit(new {type="clean"});break;
                    case "install":case "extensions":case "removeExtension":await ManageExtensions(op,val);break;
                }
            } catch(Exception ex) {
                if(!closing) Note("One Browser · "+ex.Message);
            }
        }
        void Destroy(Tab t){
            if(t.Dead)return;
            t.Dead=true;
            Controls.Remove(t.View);
            t.View.Dispose();
        }
        async Task Clear(){
            busy=true;
            var all=tabs.Values.ToList();
            if(extensionHost!=null)all.Add(extensionHost);
            try {
                foreach(var t in all) {t.View.Hide();t.Core?.Stop();}
                var profile=all.Select(t=>t.Core?.Profile).FirstOrDefault(p=>p!=null);
                if(profile!=null)await profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.AllProfile);
            } catch(Exception) { /* The next session always gets a fresh, separate data folder. */ }
            finally {
                foreach(var t in all)Destroy(t);
                tabs.Clear();extensionHost=null;contentEnv=null;
                int previous=epoch++;
                _=Task.Run(async ()=>{await Task.Delay(1700);TryDelete(Path.Combine(session,"web"+previous));});
                blocked=shownBlocked=selected=0;busy=false;
            }
        }
        async void OnClosing(object sender,FormClosingEventArgs e){
            if(allowClose)return;
            e.Cancel=true;
            if(closing)return;
            closing=true;counter.Stop();Hide();
            while(busy)await Task.Delay(50);
            StopTunnel();
            await Clear();
            try{await DisconnectVpn();}catch(Exception){MessageBox.Show("Check the VPN connection in Windows settings.",Text);}
            shell.Dispose();
            allowClose=true;
            BeginInvoke((Action)Close);
        }
    }
}
