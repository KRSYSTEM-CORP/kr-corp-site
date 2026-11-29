export const dynamic = "force-static";

// PWA del módulo Redes: se instala desde el navegador del teléfono («Añadir a pantalla de inicio»).
// El alcance es /admin porque la cookie de sesión del panel solo vale ahí.
export function GET() {
  return Response.json(
    {
      name: "KR Redes",
      short_name: "KR Redes",
      description: "Aprueba y programa el contenido de Instagram @krpos_.",
      id: "/admin/redes",
      start_url: "/admin/redes",
      scope: "/admin",
      display: "standalone",
      orientation: "portrait",
      background_color: "#09090b",
      theme_color: "#09090b",
      lang: "es",
      icons: [
        { src: "/redes-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/redes-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/redes-icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
