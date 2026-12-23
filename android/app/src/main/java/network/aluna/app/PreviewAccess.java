package network.aluna.app;

import java.net.URI;

final class PreviewAccess {
    static final String HOST = "aluna-global-network-demo-git-mobile-phase4-frank-7164.vercel.app";
    private static final String DEPLOYMENT_HOST =
        "aluna-global-network-demo-[a-z0-9]{7,16}-frank-7164\\.vercel\\.app";

    private PreviewAccess() {}

    static boolean isPreviewHost(String host) {
        return host != null && (HOST.equals(host) || host.matches(DEPLOYMENT_HOST));
    }

    private static boolean isHttpsOrigin(URI url) {
        return "https".equals(url.getScheme()) && url.getRawUserInfo() == null
            && (url.getPort() == -1 || url.getPort() == 443);
    }

    static URI shareLink(String input, URI preview) {
        if (input == null || input.length() > 4096 || !isPreviewHost(preview.getHost()) || !isHttpsOrigin(preview)) {
            return null;
        }
        try {
            URI link = URI.create(input.trim());
            String path = link.getRawPath();
            String query = link.getRawQuery();
            if (!isHttpsOrigin(link) || !preview.getHost().equals(link.getHost()) || link.getRawFragment() != null
                || !("".equals(path) || "/".equals(path) || "/login".equals(path))
                || query == null || !query.matches("_vercel_share=[A-Za-z0-9._~+%=-]{1,2048}")) {
                return null;
            }
            return link;
        } catch (IllegalArgumentException error) {
            return null;
        }
    }
}
