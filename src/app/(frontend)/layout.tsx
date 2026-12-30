import { getRequestCta } from "@/shared/config/request-cta/get-request-cta";
import { RequestCtaProvider } from "@/shared/config/request-cta/request-cta-provider";
import { getSiteInfo } from "@/shared/config/site-info/get-site-info";
import { SiteInfoProvider } from "@/shared/config/site-info/site-info-provider";
import { WishlistProvider } from "@/shared/lib/wishlist";
import { YandexMetrikaContainer } from "@/shared/lib/yandex-metrika";
import { ClientRuntimeMonitor } from "@/shared/ui/client-runtime-monitor";
import { PageTransitionProvider } from "@/shared/ui/page-transition";
import { RequestAttributionCapture } from "@/shared/ui/request-attribution-capture";
import { Toaster } from "@/shared/ui/sonner";
import { CookieWarning } from "@/widgets/cookie-warning";
import { Footer } from "@/widgets/footer";
import { Header } from "@/widgets/header";
import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Suspense } from "react";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL("https://dm-merch.ru"),
  title: {
    default: "Одежда и сувенирка с логотипом на заказ Держи Марку!",
    template: "%s — Держи Марку!",
  },
  verification: {
    google: "HNcoSQE6lUmbCqB9ht1bqA1YyqiHjaBICZGMfw94Of8",
    yandex: "884bd85350dbdd33",
  },
  description:
    "Производство мерча и сувенирной продукции с логотипом для бизнеса. От 100 000₽, цена 25% от рынка, 1571+ проект. Образцы перед поставкой, договор.",
  keywords:
    "Купить мерч, производство мерча, сувернирка, сувенирная продукция, сделать принт, изготовить футболки, толстовки, мерч для бизнеса, корпоративный мерч",
  openGraph: {
    type: "website",
    locale: "ru_RU",
    siteName: "Держи Марку!",
  },
  twitter: {
    card: "summary_large_image",
  },
  manifest: "/favicon/site.webmanifest",
  icons: {
    icon: [
      { url: "/favicon/favicon.ico", sizes: "any" },
      { url: "/favicon/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/favicon/apple-touch-icon.png", sizes: "180x180" }],
    other: [
      {
        rel: "android-chrome",
        url: "/favicon/android-chrome-192x192.png",
      },
      {
        rel: "android-chrome",
        url: "/favicon/android-chrome-512x512.png",
      },
    ],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [siteInfo, requestCta] = await Promise.all([getSiteInfo(), getRequestCta()]);

  return (
    <html lang="ru" className="text-base">
      <body>
        {/* calltouch */}
        <Script id="calltouch" strategy="afterInteractive">
          {`(function(w,d,n,c){w.CalltouchDataObject=n;w[n]=function(){w[n]["callbacks"].push(arguments)};if(!w[n]["callbacks"]){w[n]["callbacks"]=[]}w[n]["loaded"]=false;if(typeof c!=="object"){c=[c]}w[n]["counters"]=c;for(var i=0;i<c.length;i+=1){p(c[i])}function p(cId){var a=d.getElementsByTagName("script")[0],s=d.createElement("script"),i=function(){a.parentNode.insertBefore(s,a)},m=typeof Array.prototype.find === 'function',n=m?"init-min.js":"init.js";s.async=true;s.src="https://mod.calltouch.ru/"+n+"?id="+cId;if(w.opera=="[object Opera]"){d.addEventListener("DOMContentLoaded",i,false)}else{i()}}})(window,document,"ct","v0tmkm3z");`}
        </Script>
        {/* calltouch */}
        <Suspense fallback={null}>
          <YandexMetrikaContainer />
        </Suspense>
        <ClientRuntimeMonitor />
        <Suspense fallback={null}>
          <SiteInfoProvider value={siteInfo}>
            <RequestCtaProvider value={requestCta}>
              <PageTransitionProvider>
                <RequestAttributionCapture />
                <WishlistProvider>
                  <div className="site-shell">
                    <Header />
                    <main className="site-main">{children}</main>
                    <Footer />
                    <CookieWarning />
                  </div>
                </WishlistProvider>
              </PageTransitionProvider>
            </RequestCtaProvider>
          </SiteInfoProvider>
        </Suspense>
        <Toaster />
      </body>
    </html>
  );
}
