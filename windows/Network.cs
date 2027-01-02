using System;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Collections.Generic;
using Microsoft.Web.WebView2.Core;

namespace OneBrowser {
    sealed partial class Browser {
        string ownedVpn="";
        bool networkLocked,macReady;
        static readonly string PowerShellPath=Path.Combine(Environment.SystemDirectory,@"WindowsPowerShell\v1.0\powershell.exe");
        static Task<int> SystemTool(string path,string arguments,bool elevate=false){
            return Task.Run(()=>{
                var start=new ProcessStartInfo(path,arguments){
                    UseShellExecute=elevate,CreateNoWindow=true,
                    WorkingDirectory=Environment.SystemDirectory,WindowStyle=ProcessWindowStyle.Hidden
                };
                if(elevate)start.Verb="runas";
                using(var process=Process.Start(start)){
                    if(!process.WaitForExit(60000)){
                        if(!elevate)process.Kill();
                        return -1;
                    }
                    return process.ExitCode;
                }
            });
        }
        static async Task ChangeEthernet(bool restore){
            #if TEST
            throw new InvalidOperationException("Adapter changes are disabled during tests.");
            #else
            if(restore&&Microsoft.Win32.Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\OneBrowser\Ethernet","Adapter",null)==null)return;
            string script;
            using(var reader=new StreamReader(typeof(Browser).Assembly.GetManifestResourceStream("Ethernet.ps1")))
                script=reader.ReadToEnd();
            // Only the embedded script and one fixed operation may run as administrator.
            int result=await SystemTool(PowerShellPath,"-NoProfile -NonInteractive -Command \"& {"+script+
                "\n} -Operation "+(restore?"Restore":"Rotate")+"\"",true);
            switch(result){
                case 0:return;
                case 21:throw new InvalidOperationException("Connect one physical Ethernet adapter and retry.");
                case 22:throw new InvalidOperationException("This driver does not expose a Network Address setting.");
                case 23:throw new InvalidOperationException("An existing custom MAC was left unchanged.");
                case 24:throw new InvalidOperationException("Ethernet could not reconnect. The prior setting was restored.");
                default:throw new InvalidOperationException("Could not verify the Ethernet change. Check the adapter in Windows.");
            }
            #endif
        }
        static Task<int> Dial(string profile,bool disconnect){
            return SystemTool(Path.Combine(Environment.SystemDirectory,"rasdial.exe"),
                "\""+profile+"\""+(disconnect?" /disconnect":""));
        }
        async Task DisconnectVpn(){
            if(ownedVpn.Length==0)return;
            int result=await Dial(ownedVpn,true);
            if(result!=0&&result!=623&&result!=2250)throw new InvalidOperationException("Check the VPN connection in Windows settings.");
            ownedVpn="";
        }
        async Task ConnectVpn(string profile){
            if(!Regex.IsMatch(profile,@"\A[\p{L}\p{N}][\p{L}\p{N} ._()\-]{0,127}\z"))
                throw new InvalidOperationException("Choose a saved Windows VPN profile.");
            #if TEST
            throw new InvalidOperationException("VPN dialing is disabled during tests.");
            #else
            // No credentials are requested by the browser. Do not take ownership of an existing connection.
            var script="$p=Get-VpnConnection -Name '"+profile+"' -ErrorAction SilentlyContinue;"+
                "if(!$p){$p=Get-VpnConnection -Name '"+profile+"' -AllUserConnection -ErrorAction SilentlyContinue};"+
                "if(!$p){exit 2};if($p.ConnectionStatus -eq 'Connected'){exit 3};exit 0";
            int state=await SystemTool(PowerShellPath,"-NoProfile -NonInteractive -Command \""+script+"\"");
            if(state==3)return;
            if(state!=0)throw new InvalidOperationException("VPN profile unavailable. Set it up in Windows VPN settings.");
            if(await Dial(profile,false)!=0)
                throw new InvalidOperationException("VPN did not connect. Sign in and save the connection in Windows VPN settings.");
            ownedVpn=profile;
            #endif
        }
        async Task<string> CheckExit(){
            const string url="https://api.ipify.org/";
            #if TEST
            string address=Environment.GetEnvironmentVariable("ONE_CHECK_NETWORK")=="1"?"http://route-check.invalid/check":url;
            #else
            string address=url;
            #endif
            // Check through the same private WebView environment used by the tabs.
            var probe=Create(0);
            try{
                await probe.Setup;
                var core=probe.Core;
                core.Settings.IsScriptEnabled=false;
                var loaded=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
                core.NavigationStarting+=(s,e)=>{if(e.Uri!=address||e.IsRedirected)e.Cancel=true;};
                core.NavigationCompleted+=(s,e)=>loaded.TrySetResult(e.IsSuccess&&e.HttpStatusCode==200&&core.Source==address);
                probe.AllowUrl=address;core.Navigate(address);
                if(await Task.WhenAny(loaded.Task,Task.Delay(12000))!=loaded.Task||!loaded.Task.Result)return "";
                var ip=json.Deserialize<string>(await core.ExecuteScriptAsync("document.body.innerText.trim().slice(0,64)"));
                if(ip==null||!System.Net.IPAddress.TryParse(ip,out var parsed)||parsed.ToString()!=ip||parsed.GetAddressBytes().Length!=4)return "";
                using(var hash=SHA256.Create())
                    return BitConverter.ToString(hash.ComputeHash(Encoding.ASCII.GetBytes(ip))).Replace("-","").ToLowerInvariant();
            }finally{
                Destroy(probe);extensionHost=null;
            }
        }
        async Task SwitchNetwork(Dictionary<string,object> msg){
            networkLocked=true;
            string tag="",error="";
            try{
                string next=(string)msg["proxy"];
                bool vpn=(bool)msg["vpn"],mac=(bool)msg["mac"];
                bool open=msg.ContainsKey("openvpn")&&(bool)msg["openvpn"];
                if(open&&(vpn||mac||next!=""))throw new InvalidOperationException("Choose one VPN route.");
                if(!Policy.ValidProxy(next)||(vpn&&next!=""))throw new InvalidOperationException("Invalid network profile.");
                await Clear();
                busy=true;
                StopTunnel();
                await DisconnectVpn();
                if(mac&&!macReady){await ChangeEthernet(false);macReady=true;}
                if(!mac&&((bool)msg["restore"]||macReady)){await ChangeEthernet(true);macReady=false;}
                if(vpn)await ConnectVpn((string)msg["profile"]);
                if(open)next=await ConnectTunnel();
                proxy=next;
                if(open||(bool)msg["verify"])tag=await CheckExit();
                if(open&&(tag==""||tunnel.HasExited))throw new InvalidOperationException("OpenVPN exit check failed. Reconnect or use system settings.");
            }catch(InvalidOperationException ex){error=ex.Message;}
            catch(System.ComponentModel.Win32Exception){error="The network change was unavailable or cancelled.";}
            catch(Exception){error="Network setup failed. Check your settings and retry.";}
            finally{if(error!="")StopTunnel();busy=false;}
            Emit(new {type="networkResult",tag,error});
        }
    }
}
