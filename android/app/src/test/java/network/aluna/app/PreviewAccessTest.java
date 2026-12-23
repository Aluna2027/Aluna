package network.aluna.app;

import java.net.URI;
import org.junit.Test;
import static org.junit.Assert.*;

public class PreviewAccessTest {
    private static final String ORIGIN = "https://" + PreviewAccess.HOST;
    private static final URI PREVIEW = URI.create(ORIGIN);

    @Test public void acceptsOnlyTemporaryShareLinkOnConfiguredPreview() {
        URI link = PreviewAccess.shareLink(ORIGIN + "/login?_vercel_share=fixture-token", PREVIEW);
        assertNotNull(link);
        assertEquals(PreviewAccess.HOST, link.getHost());
        assertNull(PreviewAccess.shareLink(ORIGIN + "/api?_vercel_share=fixture-token", PREVIEW));
        assertNull(PreviewAccess.shareLink(ORIGIN + "/?next=elsewhere&_vercel_share=fixture-token", PREVIEW));
        assertNull(PreviewAccess.shareLink(ORIGIN + "/?_vercel_share=one&_vercel_share=two", PREVIEW));
        assertNull(PreviewAccess.shareLink(ORIGIN + "/?_vercel_share=fixture#fragment", PREVIEW));
        assertNull(PreviewAccess.shareLink(ORIGIN + "@example.test/?_vercel_share=fixture", PREVIEW));
        assertNull(PreviewAccess.shareLink("http://" + PreviewAccess.HOST + "/?_vercel_share=fixture", PREVIEW));
        assertNull(PreviewAccess.shareLink("https://" + PreviewAccess.HOST + ":8443/?_vercel_share=fixture", PREVIEW));
        assertNull(PreviewAccess.shareLink(ORIGIN + "/?_vercel_share=fixture", URI.create("https://aluna-global-network-demo.vercel.app")));
    }
}
