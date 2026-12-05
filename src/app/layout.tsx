import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { I18nProvider } from "@/lib/i18n";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "DocuBook — Turn content into beautiful PDF books",
  description:
    "DocuBook converts URLs, documents, and text into beautifully formatted, book-style PDFs.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var t=localStorage.getItem('docubook.theme');var d=t==='dark'||(t!==='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';var l=localStorage.getItem('docubook.language');if(l)document.documentElement.lang=l;if(l==='ar')document.documentElement.dir='rtl';}catch(e){}})();",
          }}
        />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-full bg-[var(--background)] text-[var(--foreground)]"
      >
        <I18nProvider>{children}</I18nProvider>
      </body>
    </html>
  );
}
