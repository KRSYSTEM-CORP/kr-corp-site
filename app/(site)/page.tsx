import { Hero } from "@/components/marketing/krpos/Hero";
import { Tour } from "@/components/marketing/krpos/Tour";
import { AssistantDemo } from "@/components/marketing/krpos/AssistantDemo";
import { Features } from "@/components/marketing/krpos/Features";
import { Plans } from "@/components/marketing/krpos/Plans";
import { FinalCta } from "@/components/marketing/krpos/FinalCta";

// La portada es solo de KR POS. El resto de la información vive en las pantallas de la barra superior.
const plan = (name: string, price: string, description: string) => ({
  "@type": "Offer", name, price, priceCurrency: "USD", description, availability: "https://schema.org/InStock",
  url: "https://krpos.krsystem-corp.com/signup",
});
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": "https://krsystem-corp.com/#org", name: "KR System", url: "https://krsystem-corp.com", logo: "https://krsystem-corp.com/logo.png", email: "contacto@krsystem-corp.com", areaServed: "VE" },
    {
      "@type": "SoftwareApplication", name: "KR POS", applicationCategory: "BusinessApplication", operatingSystem: "Web, Android, iOS", inLanguage: "es",
      publisher: { "@id": "https://krsystem-corp.com/#org" },
      description: "Punto de venta, inventario, caja, estadísticas y Asistente IA para negocios de Venezuela.",
      offers: [
        plan("Emprende", "12.99", "Primer mes $9,99. Punto de venta, inventario, compras, caja, cuentas, nómina, reportes y Contabilidad incluidos; hasta 5 usuarios, 500 productos y 20 créditos de IA."),
        plan("Pyme", "23.99", "Todo lo de Emprende con usuarios, productos y sucursales ilimitados y 100 créditos de IA."),
      ],
    },
  ],
};

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Hero />
      <Tour />
      <AssistantDemo />
      <Features />
      <Plans />
      <FinalCta />
    </>
  );
}
