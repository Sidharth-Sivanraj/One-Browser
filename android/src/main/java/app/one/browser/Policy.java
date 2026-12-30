package app.one.browser;

import android.content.res.AssetManager;
import android.net.Uri;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;

final class Policy {
    private final HashSet<String> domains = new HashSet<>(170000);
    private final Pattern paths;

    Policy(AssetManager assets) throws IOException {
        for (String name : new String[]{"domains.txt","extra-domains.txt"}) {
            try (BufferedReader r = new BufferedReader(new InputStreamReader(assets.open(name), StandardCharsets.UTF_8))) {
                String line;
                while ((line = r.readLine()) != null)
                    if (!line.isEmpty() && line.charAt(0) != '#') domains.add(line.trim());
            }
        }
        paths = Pattern.compile(read(assets,"paths.txt").trim(), Pattern.CASE_INSENSITIVE);
    }

    static String read(AssetManager assets, String file) throws IOException {
        try (InputStream in = assets.open(file); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf=new byte[16384]; int n;
            while ((n=in.read(buf))!=-1) out.write(buf,0,n);
            return out.toString("UTF-8");
        }
    }
    static boolean web(Uri uri) {
        return ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme())) &&
            uri.getHost()!=null && !uri.getHost().isEmpty() && uri.getUserInfo()==null;
    }
    boolean block(Uri uri) {
        String host=uri.getHost();
        if(host==null)return false;
        host=host.toLowerCase(Locale.ROOT);
        if(host.endsWith("."))host=host.substring(0,host.length()-1);
        while(!host.isEmpty()){
            if(domains.contains(host))return true;
            int dot=host.indexOf('.');
            if(dot<0)break;
            host=host.substring(dot+1);
        }
        return paths.matcher(Objects.toString(uri.getEncodedPath(),"")).find();
    }
    private static String canonical(Uri uri){
        return Objects.toString(uri.getHost(),"").toLowerCase(Locale.ROOT).replaceFirst("^(?:www|m)\\.","");
    }
    static boolean sameSite(String url,Uri to){
        Uri from=Uri.parse(url);
        return web(from) && canonical(from).equals(canonical(to)) &&
            !("https".equals(from.getScheme()) && "http".equals(to.getScheme()));
    }
}
