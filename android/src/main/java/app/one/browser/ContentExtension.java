package app.one.browser;

import java.io.*;
import java.util.*;
import java.util.zip.*;
import org.json.*;

// A limited manifest loader. Imported assets stay in memory, and never receive a native bridge.
final class ContentExtension {
    final String id=UUID.randomUUID().toString(), name;
    private final List<JSONObject> scripts=new ArrayList<>();
    ContentExtension(InputStream in) throws Exception {
        Map<String,String> files=new HashMap<>();
        int total=0,count=0;
        try(ZipInputStream zip=new ZipInputStream(new BufferedInputStream(in))) {
            ZipEntry entry;
            byte[] buf=new byte[8192];
            while((entry=zip.getNextEntry())!=null) {
                if(++count>256)throw new IOException("Too many files");
                ByteArrayOutputStream data=new ByteArrayOutputStream();
                int n;
                while((n=zip.read(buf))!=-1){
                    total+=n;
                    if(total>2_000_000)throw new IOException("Extension is over 2 MB");
                    data.write(buf,0,n);
                }
                String path=entry.getName();
                if(path.endsWith(".js")||path.endsWith(".css")||path.equals("manifest.json"))
                    files.put(path,data.toString("UTF-8"));
            }
        }
        JSONObject manifest=new JSONObject(Objects.requireNonNull(files.get("manifest.json")));
        if(manifest.getInt("manifest_version")!=3)throw new IOException("Manifest V3 required");
        name=manifest.getString("name");
        JSONArray defs=manifest.getJSONArray("content_scripts");
        if(defs.length()==0||defs.length()>32)throw new IOException("Unsupported script count");
        int chars=0;
        for(int i=0;i<defs.length();i++){
            JSONObject def=defs.getJSONObject(i);
            if(def.has("include_globs")||def.has("exclude_globs")||def.has("world"))
                throw new IOException("Unsupported script scope");
            StringBuilder css=new StringBuilder(),js=new StringBuilder();
            for(String type:new String[]{"css","js"}){
                JSONArray paths=def.optJSONArray(type);
                for(int j=0;paths!=null&&j<paths.length();j++){
                    String source=Objects.requireNonNull(files.get(paths.getString(j)));
                    chars+=source.length();
                    if(chars>2_000_000)throw new IOException("Scripts exceed 2 MB");
                    (type.equals("css")?css:js).append(source).append('\n');
                }
            }
            scripts.add(new JSONObject().put("include",def.getJSONArray("matches"))
                .put("exclude",def.optJSONArray("exclude_matches")).put("css",css.toString())
                .put("js",js.toString()).put("frames",def.optBoolean("all_frames")));
        }
    }
    String forPage(String url)throws JSONException{
        StringBuilder code=new StringBuilder();
        for(JSONObject rule:scripts){
            // Match in the document being injected, even if the page changed during loading.
            code.append("(()=>{if(location.href!==").append(JSONObject.quote(url)).append(")return;")
                .append("const match=p=>{if(p==='<all_urls>')return true;")
                .append("const m=/^(https?|\\*):\\/\\/([^/]+)(\\/.*)$/.exec(p);if(!m)return false;")
                .append("const [,scheme,host,path]=m,h=location.hostname;")
                .append("if(scheme!=='*'&&scheme+':'!==location.protocol)return false;")
                .append("if(host!=='*'&&host!==h&&!(host.startsWith('*.')&&(h===host.slice(2)||h.endsWith(host.slice(1)))))return false;")
                .append("const glob=path.split('*').map(x=>x.replace(/[.*+?^$\u007b\u007d()|[\\]\\\\]/g,'\\\\$&')).join('.*');")
                .append("return new RegExp('^'+glob+'$').test(location.pathname+location.search);};")
                .append("if(!").append(rule.getJSONArray("include")).append(".some(match)||")
                .append(rule.has("exclude")?rule.getJSONArray("exclude"):"[]").append(".some(match))return;")
                .append("const style=document.createElement('style');style.textContent=")
                .append(JSONObject.quote(rule.getString("css"))).append(";document.documentElement.append(style);")
                .append("(()=>{\n").append(rule.getString("js")).append("\n})();})();\n");
        }
        return code.toString();
    }
}
