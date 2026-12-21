import { requirePanel } from '@/lib/session.js'
import { PageTitle } from '@/components/ui.jsx'
import { LINK_KINDS } from '@/lib/crm/whatsappLinks.js'
import { getWhatsappLinksAction } from '../actions.js'
import WhatsappLinks from './WhatsappLinks.jsx'

export default async function WhatsappPage() {
  await requirePanel('whatsapp')
  const links = await getWhatsappLinksAction()
  const kinds = Object.entries(LINK_KINDS).map(([kind, { label, who, does }]) => ({ kind, label, who, does }))
  return (
    <div className="space-y-4">
      <div>
        <PageTitle>WhatsApp</PageTitle>
        <p className="text-sm text-slate-500">
          Cada agente es una sesión aparte (pueden ir en el mismo número). Dale <b>Vincular</b> y escanea el QR desde el celular: WhatsApp →
          Dispositivos vinculados → Vincular un dispositivo. Queda conectado aunque cierres esta página.
        </p>
      </div>
      <WhatsappLinks kinds={kinds} initial={links} />
    </div>
  )
}
