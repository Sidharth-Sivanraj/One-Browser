using System;
using System.IO;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
namespace OneBrowser {
    sealed partial class Browser {
        string TestPath(string name)=>Path.Combine(AppDomain.CurrentDomain.BaseDirectory,name);
        void Log(string s)=>File.AppendAllText(TestPath("results.log"),s+"\n");
        async Task CaptureShell(string name) {
            await Task.Delay(450);
            using(var stream=File.Create(TestPath(name+".png")))
                await shell.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
        }
        async Task SelfTest(){
            try {
                Log("Shell ready");
                if(Environment.GetEnvironmentVariable("ONE_CHECK_PIP")=="1"){
                    var ui=shell.CoreWebView2;
                    const string toggle="doAction('menu'); document.querySelector('[data-act=autoPip]').click()";
                    await ui.ExecuteScriptAsync("if(prefs.autoPip){"+toggle+"} visit('http://127.0.0.1:41872/playlist')");
                    await Task.Delay(3100);
                    var testTab=tabs[selected];
                    Log("Before "+await testTab.Core.ExecuteScriptAsync("[document.title,document.querySelector('video')?.paused,document.hidden]"));
                    await ui.ExecuteScriptAsync("$('capture').click()");
                    await Task.Delay(750);
                    await ui.ExecuteScriptAsync(toggle);
                    for(int i=0;i<24&&mini=="";i++)await Task.Delay(400);
                    Log("Automatic "+mini+" "+autoPip+" "+(ActiveForm==this)+" "+testTab.Loading);
                    if(mini!="pip")throw new Exception("No auto PiP");
                    foreach(string expected in new[]{"Clip 2","Clip 3"}){
                        if(expected=="Clip 3"){await ui.ExecuteScriptAsync("doAction('music')");await Task.Delay(950);}
                        await CaptureShell("controls-"+mini);
                        await ui.ExecuteScriptAsync("document.querySelector('#transport [data-act=next]').click()");
                        await Task.Delay(1000);
                        Log(mini+" Next "+testTab.Core.DocumentTitle);
                        if(testTab.Core.DocumentTitle!=expected)throw new Exception("Next did not change tracks");
                        await ui.ExecuteScriptAsync("doAction('restore')");
                        await Task.Delay(2200);
                        if(mini!="")throw new Exception("Auto PiP reopened after expand");
                    }
                    await ui.ExecuteScriptAsync(toggle);
                    await ui.ExecuteScriptAsync("doAction('routes');$('openVpn').open=true");
                    await CaptureShell("openvpn");
                    Log("PiP passed");
                    return;
                }
                if(Environment.GetEnvironmentVariable("ONE_CHECK_ADS")=="1"){
                    foreach(string path in new[]{"testing","extreme-test","web-banners","native-ads","pop-under-ads","push-notification-ads","content-blockers","adblock-detector","alternate-content"}){
                        string prefix=path=="testing"||path=="extreme-test"?"":"advanced-adblocker-test/";
                        int before=blocked;
                        await shell.CoreWebView2.ExecuteScriptAsync("visit('https://canyoublockit.com/"+prefix+path+"/')");
                        await Task.Delay(1800);
                        for(int i=0;i<32&&tabs[selected].Loading;i++)await Task.Delay(400);
                        await Task.Delay(3900);
                        var testTab=tabs[selected];
                        Log(path+" blocked="+(blocked-before)+" "+await testTab.Core.ExecuteScriptAsync(@"(()=>{
                            const shown=s=>[...document.querySelectorAll(s)].filter(x=>x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden');
                            return {title:document.title,body:document.body.innerText.length,
                              ads:shown('ins.adsbygoogle,iframe[src*=""adsystem""],iframe[src*=""bannersnack""],#interads,#AlternateMessage img,.an-advert-banner,.ad_widget,.adBanner').length,
                              frames:shown('iframe').map(x=>x.hostname||x.src.slice(0,55)),popups:window.open('about:blank')===null,
                              notifications:window.Notification?.permission,overlays:shown('body>*').filter(x=>getComputedStyle(x).position==='fixed'&&x.offsetHeight>150).map(x=>x.id||x.className)};
                        })()"));
                    }
                    return;
                }
                if(Environment.GetEnvironmentVariable("ONE_CHECK_WATCH")=="1"){
                    // Exercise the real watch-page layout with media deliberately blocked.
                    await shell.CoreWebView2.ExecuteScriptAsync("visit('https://www.youtube.com/watch?v=jNQXAC9IVRw')");
                    for(int n=0;n<10;n++){
                        await Task.Delay(1500);
                        if(!tabs.TryGetValue(selected,out var page)||page.Core==null)continue;
                        Log("Watch "+await page.Core.ExecuteScriptAsync(@"(()=>{
                            const v=document.querySelector('#movie_player video');
                            return [document.readyState,window.ytInitialPlayerResponse?.playabilityStatus?.status,
                              v?.readyState,v?.paused,v?.currentTime,performance.getEntriesByType('navigation')[0]?.type,
                              [...document.querySelectorAll('[role=dialog],.ytp-error-content,.ytp-large-play-button,.ytp-cued-thumbnail-overlay')]
                              .filter(e=>e.getClientRects().length).map(e=>e.tagName+'.'+e.className)];
                        })()"));
                    }
                    return;
                }
                if(Environment.GetEnvironmentVariable("ONE_CHECK_FIRST")=="1"){
                    var ui=shell.CoreWebView2;
                    await ui.ExecuteScriptAsync(@"const originalKey=youtubeVideoKey;
                      youtubeVideoKey=url=>originalKey(url.replace('127.0.0.1:41872','www.youtube.com'));
                      visit('http://127.0.0.1:41872/first-video')");
                    async Task ExpectTitle(string expected){
                        for(int n=0;n<110;n++){
                            await Task.Delay(120);
                            if(tabs.TryGetValue(selected,out var tab)&&tab.Core?.DocumentTitle==expected){
                                Log(await tab.Core.ExecuteScriptAsync("document.body.innerText"));return;
                            }
                        }
                        if(tabs.TryGetValue(selected,out var last)&&last.Core!=null)
                            Log(await last.Core.ExecuteScriptAsync("[document.body.innerText,document.visibilityState]"));
                        throw new TimeoutException(expected);
                    }
                    await ExpectTitle("Recovery passed");
                    await ui.ExecuteScriptAsync("doAction('wipe')");
                    for(int n=0;n<50&&await ui.ExecuteScriptAsync("active.url")!="\"\"";n++)await Task.Delay(100);
                    await ui.ExecuteScriptAsync("visit('http://127.0.0.1:41872/watch?v=healthytest')");
                    await ExpectTitle("Playing uninterrupted");
                    return;
                }
                if(Environment.GetEnvironmentVariable("ONE_CHECK_NETWORK")=="1"){
                    var ui=shell.CoreWebView2;
                    await Task.Delay(450);
                    await ui.ExecuteScriptAsync("doAction('routes');$('vpnOn').click();doAction('rotate')");
                    await CaptureShell("network");
                    Log("VPN validation "+await ui.ExecuteScriptAsync("document.querySelector('#sheet output').textContent"));
                    await ui.ExecuteScriptAsync("$('vpnOn').click();$('pool').value='http://127.0.0.1:41872';$('autoRoute').click();doAction('rotate')");
                    await Task.Delay(2500);
                    Log("First exit "+await ui.ExecuteScriptAsync("[networkLock,route,prefs.network?.tag?.length,lastCheck,networkMessage]"));
                    await ui.ExecuteScriptAsync("startNetwork(options(),options().pool,true)");
                    await Task.Delay(2500);
                    Log("Same exit "+await ui.ExecuteScriptAsync("[networkLock,networkMessage]"));
                    await ui.ExecuteScriptAsync("visit('http://route-check.invalid/')");
                    await Task.Delay(250);
                    Log("Blocked tabs "+tabs.Count);
                    await ui.ExecuteScriptAsync("if($('autoRoute').checked)$('autoRoute').click();$('pool').value='';doAction('rotate')");
                    await Task.Delay(1200);
                    Log("Disabled "+await ui.ExecuteScriptAsync("[networkLock,route,prefs.network]"));
                    return;
                }
                bool handoff=Environment.GetEnvironmentVariable("ONE_CHECK_HANDOFF")=="1";
                if(handoff||Environment.GetEnvironmentVariable("ONE_CHECK_CORNER")=="1"){
                    string path=handoff?"ad-handoff":"skip-corner";
                    string title=handoff?"Handoff complete":"Corner test complete";
                    await shell.CoreWebView2.ExecuteScriptAsync("visit('http://127.0.0.1:41872/"+path+"')");
                    for(int n=0;n<100;n++){
                        await Task.Delay(120);
                        if(tabs.TryGetValue(selected,out var page)&&page.Core?.DocumentTitle==title){
                            Log(path+" "+await page.Core.ExecuteScriptAsync("results"));return;
                        }
                    }
                    Log(await tabs[selected].Core.ExecuteScriptAsync("document.body.innerText"));
                    throw new TimeoutException(path);
                }
                if(Environment.GetEnvironmentVariable("ONE_CHECK_SAVED")=="1"){
                    var ui=shell.CoreWebView2;
                    await Task.Delay(600);
                    Log("Previous saved settings "+await ui.ExecuteScriptAsync("[prefs.engine,prefs.bookmarks.length]"));
                    await ui.ExecuteScriptAsync("doAction('engines');doAction('chooseEngine',1)");
                    await Task.Delay(300);
                    Log("Search settings "+await ui.ExecuteScriptAsync(@"(()=>{
                        const sendOriginal=send;
                        let url;
                        try{
                            send=(op,info)=>{if(op==='visit')url=info.url;};
                            $('once').value='Bing';$('query').value='lake & dusk';
                            $('search').requestSubmit();
                            return [url,$('once').value,resolveAddress('next search'),resolveAddress('sample.org')];
                        }finally{send=sendOriginal;}
                    })()"));
                    await ui.ExecuteScriptAsync("visit('http://127.0.0.1:41872/player')");
                    await Task.Delay(1700);
                    await ui.ExecuteScriptAsync("$('star').click();$('bookmarkName').value='Lake <test>';document.querySelector('[data-act=saveBookmark]').click();doAction('bookmarks')");
                    await CaptureShell("bookmarks");
                    Log("Save "+await ui.ExecuteScriptAsync("[prefs.bookmarks,$('savedList').innerText,$('star').title]"));
                    Log("Filter "+await ui.ExecuteScriptAsync("$('findSaved').value='missing';$('findSaved').oninput();$('savedList').innerText"));
                    await ui.ExecuteScriptAsync("doAction('editBookmark',0);$('bookmarkName').value='Renamed';doAction('saveBookmark',0);doAction('dismiss');doAction('home');doAction('bookmarks');doAction('openBookmark',0)");
                    await Task.Delay(1250);
                    Log("Reopen "+await ui.ExecuteScriptAsync("[active.url,prefs.bookmarks]"));
                    await ui.ExecuteScriptAsync("doAction('wipe')");
                    await Task.Delay(1000);
                    Log("After clear "+await ui.ExecuteScriptAsync("[prefs.engine,prefs.bookmarks]"));
                    Log("Persisted "+File.ReadAllText(Prefs));
                    await ui.ExecuteScriptAsync("doAction('bookmarks');doAction('editBookmark',0);doAction('removeBookmark',0);doAction('chooseEngine',0)");
                    await Task.Delay(350);
                    Log("Delete "+await ui.ExecuteScriptAsync("[prefs.engine,prefs.bookmarks]"));
                    return;
                }
                if(Environment.GetEnvironmentVariable("ONE_CHECK_STARTUP")=="1"){
                    Log("Home ms "+(DateTime.Now-System.Diagnostics.Process.GetCurrentProcess().StartTime).TotalMilliseconds);
                    await Task.Delay(900);
                    var elapsed=System.Diagnostics.Stopwatch.StartNew();
                    await shell.CoreWebView2.ExecuteScriptAsync("visit('http://127.0.0.1:41872/player')");
                    while(elapsed.ElapsedMilliseconds<9000){
                        if(tabs.TryGetValue(selected,out var current)&&current.Core!=null&&current.Navigation!=0&&!current.Loading){
                            Log("First page ms "+elapsed.ElapsedMilliseconds+" "+current.Core.DocumentTitle);
                            return;
                        }
                        await Task.Delay(10);
                    }
                    throw new TimeoutException("First page");
                }
                if(Environment.GetEnvironmentVariable("ONE_CHECK_SKIPS")=="1"){
                    await shell.CoreWebView2.ExecuteScriptAsync("doAction('skipper')");
                    await CaptureShell("auto-skipper");
                    await shell.CoreWebView2.ExecuteScriptAsync("doAction('dismiss');visit('http://127.0.0.1:41872/skipper')");
                    await Task.Delay(3150);
                    var test=tabs[selected].Core;
                    Log("Ad actions "+await test.ExecuteScriptAsync("actions"));
                    foreach(var kind in new[]{"intro","sponsor","recap"}){
                        await test.ExecuteScriptAsync("display('"+kind+"')");
                        await Task.Delay(950);
                        Log(kind+" "+await test.ExecuteScriptAsync("[actions,!!document.querySelector('[data-one-skip-ui]')]"));
                        using(var stream=File.Create(TestPath("prompt-"+kind+".png")))
                            await test.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
                    }
                    await shell.CoreWebView2.ExecuteScriptAsync("send('skipOptions',{mask:6})");
                    await Task.Delay(350);
                    await test.ExecuteScriptAsync("display('ad')");
                    await Task.Delay(1100);
                    Log("Off "+await test.ExecuteScriptAsync("actions"));
                    await shell.CoreWebView2.ExecuteScriptAsync("send('skipOptions',{mask:7})");
                    await Task.Delay(900);
                    Log("On "+await test.ExecuteScriptAsync("actions"));
                    // Simulate the static YouTube end card without contacting a live video service.
                    await test.ExecuteScriptAsync(@"{
                        const root=document.querySelector('section');
                        root.id='movie_player';
                        root.className='html5-video-player';
                        const badge=document.createElement('div');
                        badge.textContent='Sponsored ⓘ';
                        const cta=document.createElement('button');
                        cta.textContent='Learn more';
                        cta.onclick=()=>actions.push('learn-more');
                        root.append(badge,cta);
                        btn.textContent='Skip';btn.disabled=true;btn.hidden=false;
                        btn.onclick=()=>{btn.hidden=true;actions.push('plain-skip');};
                    }");
                    await test.ExecuteScriptAsync(Asset("filter.js").Replace("location.hostname","'www.youtube.com'").Replace("__oneSkipConfig","__oneCardTest"));
                    await Task.Delay(480);
                    Log("Card disabled "+await test.ExecuteScriptAsync("actions"));
                    await test.ExecuteScriptAsync("btn.disabled=false");
                    await Task.Delay(480);
                    Log("Card enabled "+await test.ExecuteScriptAsync("actions"));
                    return;
                }
                if(Environment.GetEnvironmentVariable("ONE_CHECK_LOAD")=="1"){
                    foreach(string address in new[]{"https://www.youtube.com/","https://www.twitch.tv/","https://timesofindia.indiatimes.com/","http://127.0.0.1:41872/empty-first","http://127.0.0.1:41872/drop-first"}){
                        await shell.CoreWebView2.ExecuteScriptAsync("newTab();visit("+json.Serialize(address)+")");
                        await Task.Delay(address.StartsWith("https:")?8000:3800);
                        if(selected==0){Log(address+" hidden "+await shell.CoreWebView2.ExecuteScriptAsync("[active.url,active.error,panel]"));continue;}
                        var page=tabs[selected];
                        Log(address+" id="+page.Id+" state="+WindowState+" form="+Visible+" visible="+page.View.Visible+" "+await page.Core.ExecuteScriptAsync("[location.href,document.readyState,document.title,document.body?.innerText.length,document.visibilityState]"));
                    }
                    return;
                }
                await CaptureShell("start");
                await shell.CoreWebView2.ExecuteScriptAsync("doAction('protect')");
                await CaptureShell("protect");
                await shell.CoreWebView2.ExecuteScriptAsync("visit('http://127.0.0.1:41872/')");
                await Task.Delay(2400);
                var t=tabs[selected];
                var c=t.Core;
                Log("URL "+c.Source+" blocked "+blocked);
                Log("Page "+await c.ExecuteScriptAsync("[document.title,typeof window.chrome?.webview,getComputedStyle(document.querySelector('.ad-banner')).display,document.body.dataset.status]"));
                Log("Reader "+await c.ExecuteScriptAsync(reader));
                using(var stream=File.Create(TestPath("reader.png")))
                    await c.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
                Log("Reader "+await c.ExecuteScriptAsync(reader));
                Log("Set cookie "+await c.ExecuteScriptAsync("document.cookie='one=1';document.cookie"));
                await c.ExecuteScriptAsync("location.assign('/hop')");
                await Task.Delay(350);Log("After redirect "+c.Source+" blocked "+blocked);
                await shell.CoreWebView2.ExecuteScriptAsync("visit('http://127.0.0.1:41872/player')");
                await Task.Delay(1100);
                await shell.CoreWebView2.ExecuteScriptAsync("doAction('pip')");
                await Task.Delay(850);
                Log("PiP "+mini+" "+TopMost+" "+await c.ExecuteScriptAsync("[innerWidth,innerHeight,document.querySelector('video').getBoundingClientRect().toJSON(),getComputedStyle(document.querySelector('h1')).visibility]"));
                await shell.CoreWebView2.ExecuteScriptAsync("volume.value='64';volume.dispatchEvent(new Event('input'))");
                await Task.Delay(520);
                Log("Video volume "+await c.ExecuteScriptAsync("[document.querySelector('video').volume,document.querySelector('video').muted]"));
                await CaptureShell("video-controls");
                Size=MinimumSize;
                await CaptureShell("video-narrow");
                Log("Narrow controls "+await shell.CoreWebView2.ExecuteScriptAsync("[innerWidth,volume.clientWidth,document.querySelector('#mini [data-act=restore]').getBoundingClientRect().right]"));
                Size=new System.Drawing.Size(540,340);
                await Task.Delay(300);
                using(var stream=File.Create(TestPath("video.png")))
                    await c.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
                await shell.CoreWebView2.ExecuteScriptAsync("doAction('restore')");
                await Task.Delay(300);
                Log("Restore "+mini+" "+TopMost+" "+await c.ExecuteScriptAsync("getComputedStyle(document.querySelector('h1')).visibility"));
                await shell.CoreWebView2.ExecuteScriptAsync("doAction('music')");
                await Task.Delay(1400);
                await shell.CoreWebView2.ExecuteScriptAsync("volume.value='37';volume.dispatchEvent(new Event('input'))");
                await Task.Delay(540);
                string levels="[document.querySelector('video').volume,document.querySelector('video').muted]";
                Log("Volume "+await c.ExecuteScriptAsync(levels));
                await CaptureShell("music");
                var bounds=new ResizeRect{Left=Left,Top=Top,Right=Left+600,Bottom=Bottom};
                SizeMusic(ref bounds,2);
                Size=new System.Drawing.Size(bounds.Right-bounds.Left,bounds.Bottom-bounds.Top);
                await CaptureShell("music-wide");
                Log("Scaled music "+Size+" "+await shell.CoreWebView2.ExecuteScriptAsync("[innerWidth,innerHeight,volume.clientWidth]"));
                await shell.CoreWebView2.ExecuteScriptAsync("speaker.click()");
                await Task.Delay(250);
                Log("Muted "+await c.ExecuteScriptAsync(levels));
                await shell.CoreWebView2.ExecuteScriptAsync("speaker.click()");
                await Task.Delay(250);
                Log("Unmuted "+await c.ExecuteScriptAsync(levels));
                Log("Music "+mini+" "+TopMost+" "+await shell.CoreWebView2.ExecuteScriptAsync("[document.getElementById('trackName').textContent,document.getElementById('art').className]"));
                await shell.CoreWebView2.ExecuteScriptAsync("doAction('play')");
                await Task.Delay(250);Log("Paused "+await c.ExecuteScriptAsync("document.querySelector('video').paused"));
                await shell.CoreWebView2.ExecuteScriptAsync("doAction('play')");
                await Task.Delay(250);Log("Resumed "+await c.ExecuteScriptAsync("!document.querySelector('video').paused"));
                await shell.CoreWebView2.ExecuteScriptAsync("doAction('restore')");
                await Task.Delay(300);
                Log("Restored scale "+shell.ZoomFactor+" "+Size);
                var root=TestPath("extension");
                Directory.CreateDirectory(root);
                File.WriteAllText(Path.Combine(root,"manifest.json"),"{\"name\":\"Local smoke test\",\"version\":\"1.0\",\"manifest_version\":3}");
                var ext=await c.Profile.AddBrowserExtensionAsync(root);
                Log("Extension "+ext.Name);
                await ext.RemoveAsync();
                await shell.CoreWebView2.ExecuteScriptAsync("doAction('wipe')");
                await Task.Delay(1300);
                Log("Tabs after wipe "+tabs.Count);
                await shell.CoreWebView2.ExecuteScriptAsync("visit('http://127.0.0.1:41872/')");
                await Task.Delay(2000);
                Log("Cookies after wipe "+await tabs[selected].Core.ExecuteScriptAsync("document.cookie"));
                await shell.CoreWebView2.ExecuteScriptAsync("doAction('routes');document.getElementById('pool').value='http://127.0.0.1:41872';doAction('rotate')");
                await Task.Delay(1000);
                await shell.CoreWebView2.ExecuteScriptAsync("visit('http://route-check.invalid/')");
                await Task.Delay(2300);
                Log("Proxy test "+await tabs[selected].Core.ExecuteScriptAsync("document.title"));
                Log("Done");
            }catch(Exception ex){Log(ex.ToString());}
            finally{Close();}
        }
    }
}
