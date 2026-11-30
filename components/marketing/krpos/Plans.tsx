import { Reveal } from "@/components/marketing/Reveal";

const SIGNUP = "https://krpos.krsystem-corp.com/signup";

const PLANS = [
  { name: "Emprende", price: "$12,99", first: "$9,99", note: "luego $12,99 al mes", tag: "Todo lo que necesita tu negocio para vender y controlar, desde el día uno", items: ["Punto de venta completo: cobra en Bs, $ y €, a crédito y también sin internet", "Inventario con alertas de stock bajo, unidades de medida (litros, kilos, piezas) y aumento de precios con un clic", "Compras, proveedores y cuentas por pagar", "Caja con apertura, cierre y Corte Z, y cuentas bancarias con el saldo de cada una", "Cuentas por cobrar, gastos, nómina y empleados", "Clientes, cotizaciones y promociones", "Reportes, estadísticas y estados de resultados", "Contabilidad incluida: libro de impuestos con IVA", "Asistente IA con 20 créditos al mes y videos de aprendizaje", "Hasta 5 usuarios, 500 productos y 1 sucursal"], featured: false },
  { name: "Pyme", price: "$23,99", note: "por mes", first: null, tag: "Sin límites para crecer: todo tu equipo, todo tu inventario, todas tus sedes", items: ["Todo lo de Emprende, y además:", "Usuarios ilimitados: suma a todo tu equipo con su propio acceso y permisos", "Productos ilimitados: sin tope en tu inventario", "Sucursales ilimitadas, cada una con su inventario y su caja, y traspasos entre sedes", "Asistente IA con 100 créditos al mes: 5 veces más para consultar tus números", "Vista de todas tus sedes en un solo lugar: ventas, ganancia y pedidos"], featured: true },
];

export function Plans() {
  return (
    <section id="planes" aria-label="Planes de KR POS" className="px-5 py-24 sm:py-32">
      <div className="mx-auto max-w-6xl">
        <Reveal className="text-center">
          <p className="text-base font-semibold text-[#c9a6e8]">Planes</p>
          <h2 className="mx-auto mt-2 max-w-3xl text-balance text-[clamp(2.25rem,6vw,4.25rem)] font-bold leading-[1.05] tracking-[-0.04em]">Elige el tamaño de tu negocio.</h2>
          <p className="mx-auto mt-4 max-w-xl text-xl text-[#a1a1a6]">Precios en dólares, pagados en bolívares a la tasa BCV del día.</p>
        </Reveal>
        <div className="mx-auto mt-14 grid max-w-4xl gap-5 md:grid-cols-2">
          {PLANS.map((p, i) => (
            <Reveal key={p.name} delay={i * 0.08} className={`relative flex flex-col transition-transform duration-300 hover:-translate-y-2 rounded-[2rem] p-8 sm:p-10 ${p.featured ? "border border-[#8da2ff]/60 bg-gradient-to-b from-[#2a2470] to-[#150f33] shadow-[0_30px_100px_rgba(79,70,229,0.4)]" : "border border-white/10 bg-white/[0.04]"}`}>
              {p.featured && <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-white px-3 py-1 text-xs font-bold text-black">Más elegido</span>}
              <h3 className="text-2xl font-bold">{p.name}</h3>
              <p className="mt-1 text-[#a1a1a6]">{p.tag}</p>
              {p.first ? (
                <div className="mt-6">
                  <span className="inline-block rounded-full bg-gradient-to-r from-[#433ddd] to-[#e2098c] px-3 py-1 text-xs font-bold uppercase tracking-wider">Primer mes</span>
                  <p className="mt-2 text-6xl font-bold tracking-tight">{p.first}</p>
                  <p className="mt-1 text-base text-[#c9a6e8]">Luego quedas pagando {p.price} al mes</p>
                </div>
              ) : (
                <>
                  <p className="mt-6 text-5xl font-bold tracking-tight">{p.price}</p>
                  <p className="mt-1 text-sm text-[#c9a6e8]">{p.note}</p>
                </>
              )}
              <ul className="mt-7 flex flex-1 flex-col gap-3 text-base">
                {p.items.map((it) => (
                  <li key={it} className="flex gap-3"><span aria-hidden="true" className="mt-0.5 text-[#8da2ff]">✓</span>{it}</li>
                ))}
              </ul>
              <a href={SIGNUP} className={`mt-8 rounded-full px-6 py-3 text-center text-base font-semibold transition-transform duration-150 active:scale-[0.97] ${p.featured ? "bg-white text-black" : "border border-white/30 hover:bg-white/10"}`}>
                Probar 15 días gratis
              </a>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
