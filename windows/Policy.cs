using System;
using System.IO;
using System.Text.RegularExpressions;
using System.Collections.Generic;

namespace OneBrowser {
    sealed class Policy {
        readonly HashSet<string> domains = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        readonly Regex paths;
        public Policy(string assets) {
            foreach (string file in new[] { "domains.txt", "extra-domains.txt" })
                foreach (string line in File.ReadLines(Path.Combine(assets,file)))
                    if (line.Length > 0 && line[0]!='#') domains.Add(line.Trim());
            paths = new Regex(File.ReadAllText(Path.Combine(assets,"paths.txt")).Trim(),
                RegexOptions.IgnoreCase | RegexOptions.CultureInvariant | RegexOptions.Compiled);
        }
        public static bool Web(string url, out Uri uri) {
            return Uri.TryCreate(url,UriKind.Absolute,out uri) && (uri.Scheme=="http" || uri.Scheme=="https")
                && uri.Host.Length>0 && uri.UserInfo.Length==0;
        }
        public bool Block(Uri uri) {
            string host = uri.IdnHost.TrimEnd('.');
            while (host.Length > 0) {
                if (domains.Contains(host)) return true;
                int i = host.IndexOf('.');
                if (i<0) break;
                host = host.Substring(i+1);
            }
            return paths.IsMatch(uri.AbsolutePath);
        }
        static string Canonical(Uri uri) => Regex.Replace(uri.IdnHost.TrimEnd('.'),@"^(?:www|m)\.","",RegexOptions.IgnoreCase);
        public static bool SameSite(string from, Uri to) =>
            Web(from,out var source) && Canonical(source).Equals(Canonical(to),StringComparison.OrdinalIgnoreCase)
            && !(source.Scheme=="https" && to.Scheme=="http");
        public static bool ValidProxy(string proxy) {
            return proxy=="" || (Regex.IsMatch(proxy,@"^https?://[a-zA-Z0-9][a-zA-Z0-9._-]*:[0-9]{1,5}$",RegexOptions.IgnoreCase)
                && Web(proxy,out var uri) && uri.Port>0);
        }
    }
}
