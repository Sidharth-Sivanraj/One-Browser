using System;
using System.IO;
using System.Text;
using System.Windows.Forms;
using System.Drawing;
using System.Diagnostics;
using System.Threading.Tasks;

namespace OneBrowser {
    sealed partial class Browser {
        Process tunnel;
        string[] openProfile;
        void PrepareOpenVpn(){
            openProfile=null;
            using(var picker=new OpenFileDialog{Title="Choose a trusted OpenVPN profile",Filter="OpenVPN profile|*.ovpn",RestoreDirectory=true}){
                if(picker.ShowDialog(this)!=DialogResult.OK)return;
                byte[] profile;
                try{
                    using(var input=File.OpenRead(picker.FileName)){
                        if(input.Length<=0||input.Length>262144){Note("Choose an .ovpn file up to 256 KB.");return;}
                        profile=new BinaryReader(input).ReadBytes((int)input.Length);
                    }
                }catch(Exception){Note("Could not read the selected profile.");return;}
                using(var form=new Form{Text="OpenVPN · One Browser",StartPosition=FormStartPosition.CenterParent,
                        MinimizeBox=false,MaximizeBox=false,FormBorderStyle=FormBorderStyle.FixedDialog,
                        ClientSize=new Size(420,322),Font=new Font("Segoe UI",10f),AutoScaleMode=AutoScaleMode.Dpi}){
                    form.Controls.Add(new Label{Text="Use your provider’s OpenVPN login. Only use a profile you trust. Connecting closes all tabs and clears site data.",
                        Left=18,Top=14,Width=384,Height=62});
                    TextBox Field(string label,int top,bool password=false){
                        form.Controls.Add(new Label{Text=label,Left=18,Top=top,Width=384,Height=22});
                        var input=new TextBox{Left=18,Top=top+22,Width=384,MaxLength=512,UseSystemPasswordChar=password};
                        form.Controls.Add(input);return input;
                    }
                    var username=Field("OpenVPN username",77);
                    var password=Field("OpenVPN password",134,true);
                    var identity=Field("Server certificate hostname if missing from profile",191);
                    var connect=new Button{Text="Connect",Left=300,Top=267,Width=102,Height=35,DialogResult=DialogResult.OK,Enabled=false};
                    var cancel=new Button{Text="Cancel",Left=190,Top=267,Width=102,Height=35,DialogResult=DialogResult.Cancel};
                    form.Controls.Add(connect);form.Controls.Add(cancel);form.AcceptButton=connect;form.CancelButton=cancel;
                    username.TextChanged+= (s,e)=>connect.Enabled=username.Text.Trim().Length>0&&password.TextLength>0;
                    password.TextChanged+= (s,e)=>connect.Enabled=username.Text.Trim().Length>0&&password.TextLength>0;
                    if(form.ShowDialog(this)!=DialogResult.OK)return;
                    string Encode(string s)=>Convert.ToBase64String(Encoding.UTF8.GetBytes(s));
                    openProfile=new[]{Convert.ToBase64String(profile),Encode(username.Text.Trim()),Encode(password.Text),Encode(identity.Text.Trim())};
                    password.Clear();
                    Emit(new {type="openVpnPrepared"});
                }
            }
        }
        void StopTunnel(){
            var child=tunnel;tunnel=null;
            if(child==null)return;
            try{child.StandardInput.Close();}catch(Exception){}
            child.Dispose();
        }
        async Task<string> ConnectTunnel(){
            var parts=openProfile;openProfile=null;
            if(parts==null)throw new InvalidOperationException("Import a trusted .ovpn file.");
            var path=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"OneVpn.exe");
            var child=Process.Start(new ProcessStartInfo(path){
                WorkingDirectory=AppDomain.CurrentDomain.BaseDirectory,UseShellExecute=false,
                RedirectStandardInput=true,RedirectStandardOutput=true,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden
            });
            tunnel=child;
            try{
                foreach(string part in parts)await child.StandardInput.WriteLineAsync(part);
                await child.StandardInput.FlushAsync();
                var result=child.StandardOutput.ReadLineAsync();
                if(await Task.WhenAny(result,Task.Delay(35000))!=result)throw new IOException();
                var reply=await result;
                if(reply=="IDENTITY")throw new InvalidOperationException("Enter the certificate hostname from your provider for this IP-only profile.");
                if(reply=="PROFILE")throw new InvalidOperationException("Use a current inline .ovpn profile with a CA and username authentication.");
                if(!int.TryParse(reply,out int port)||port<=0||port>65535||child.HasExited)throw new IOException();
                return "http://127.0.0.1:"+port;
            }catch(InvalidOperationException){StopTunnel();throw;}
            catch(Exception){StopTunnel();throw new InvalidOperationException("OpenVPN failed. Check the profile, login and server.");}
            finally{Array.Clear(parts,0,parts.Length);}
        }
        void CheckTunnel(){
            if(tunnel==null||busy||closing||networkLocked||!tunnel.HasExited)return;
            networkLocked=true;
            StopTunnel();
            if(mini!="")RestorePlayer();
            SetFullScreen(false);
            foreach(var tab in tabs.Values)tab.Core?.Stop();
            Emit(new {type="openVpnLost"});
        }
    }
}
