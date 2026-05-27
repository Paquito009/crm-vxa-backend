# VXA Agency — CRM Backend

Integración **Tally → API → Airtable** con automatización **Make → WhatsApp**.

## A. Esquema de Airtable

Crea una base llamada **VXA Leads** y una tabla **Leads** con estos campos:

| Nombre del campo (exacto) | Tipo en Airtable | Obligatorio | Notas |
|---------------------------|------------------|-------------|--------|
| **Contact Name** | Single line text | Sí | Nombre del contacto |
| **Agency Name** | Single line text | No | Nombre de la agencia |
| **WhatsApp** | Phone number | Sí | Formato E.164: `+54911...` |
| **Challenge** | Long text *o* Multiple select | Sí | Retos del lead (web usa multi-select) |
| **Lead Status** | Single select | Sí | Opciones abajo |
| **Submitted At** | Created time | Auto | Fecha de alta automática |
| **Internal Note** | Long text | No | Notas internas del equipo |
| **Agents** | Single select | No | `1–5`, `6–15`, `16–30`, `30+` |
| **Leads Per Week** | Single select | No | `Less than 10`, `10–30`, etc. |
| **Source** | Single select | No | `Tally`, `Website`, `API`, `Manual` |

### Opciones para **Lead Status**

```
Nuevo
En contacto
Calificado
Propuesta enviada
Cerrado — ganado
Cerrado — perdido
```

Valor por defecto desde la API: **Nuevo** (`AIRTABLE_DEFAULT_LEAD_STATUS`).

### Alternativa para **Submitted At**

Si prefieres control manual desde la API, usa **Date** (include time) en lugar de Created time. El código puede ampliarse enviando `Submitted At` en el payload.

---

## B. Arquitectura del flujo

```
Tally (form) ──POST──► crm-vxa-backend (/api/leads)
                              │
                              ▼
                         Airtable (Leads)
                              │
                    (trigger: record created)
                              ▼
                         Make.com scenario
                              │
                              ▼
                    WhatsApp (Business API / Twilio / 360dialog)
```

---

## C. Variables de entorno

Copia `.env.example` → `.env.local`:

```bash
cp .env.example .env.local
```

| Variable | Descripción |
|----------|-------------|
| `CRM_API_KEY` | Secreto compartido con Tally/Make |
| `AIRTABLE_API_KEY` | Personal Access Token de Airtable |
| `AIRTABLE_BASE_ID` | `app...` de la URL de la base |
| `AIRTABLE_TABLE_NAME` | Por defecto `Leads` |

---

## D. Probar localmente

```bash
cd crm-vxa-backend
npm install
npm run dev
```

Servidor en **http://localhost:3001** (puerto 3001 para no chocar con la web en 3000).

### Health check

```bash
curl http://localhost:3001/api/leads
```

### Crear un lead de prueba

```bash
curl -X POST http://localhost:3001/api/leads \
  -H "Content-Type: application/json" \
  -H "x-api-key: TU_CRM_API_KEY" \
  -d '{
    "agency_name": "Cape Town Realty",
    "contact_name": "Sarah Naidoo",
    "whatsapp": "+27821234567",
    "challenge": "Slow lead response time",
    "agents": "6–15 agents",
    "leads_per_week": "30–60"
  }'
```

Respuesta esperada **201**:

```json
{
  "success": true,
  "record_id": "recXXXXXXXX",
  "created_time": "2026-05-23T..."
}
```

### Errores de validación (ejemplos)

| Caso | HTTP | Mensaje |
|------|------|---------|
| Sin API key | 401 | Unauthorized |
| WhatsApp sin `+` | 400 | E.164 format |
| `challenge` vacío | 400 | challenge is required |

### Conectar Tally

En Tally → Connect → Webhooks → URL:

`https://TU-DOMINIO/api/leads`

Headers: `x-api-key: <CRM_API_KEY>`

Mapea campos del formulario a: `contact_name`, `whatsapp`, `challenge`, etc.

---

## E. Guía Make — WhatsApp al crear lead en Airtable

### Escenario recomendado

**Trigger:** Airtable — Watch records  
**Action:** WhatsApp — Send a message (según tu proveedor conectado en Make)

### Paso a paso

1. **Cuenta Airtable en Make**  
   - Make → Connections → Airtable → OAuth con permiso en tu base **VXA Leads**.

2. **Nuevo escenario**  
   - Click **Create a new scenario**.

3. **Módulo 1 — Trigger: Airtable**  
   - Busca **Airtable** → **Watch records**.  
   - Base: `VXA Leads`  
   - Table: `Leads`  
   - Trigger field: **Created time** (o Last modified time si re-disparas).  
   - Limit: `1` (cada nuevo registro).  
   - From now on: activa solo registros nuevos tras publicar.

4. **Filtro (opcional pero recomendado)**  
   - Router o Filter después del trigger:  
     - `Lead Status` = `Nuevo`  
     - `WhatsApp` is not empty  

5. **Módulo 2 — WhatsApp**  
   Dependiendo de tu stack:
   - **WhatsApp Business Cloud** (Meta): módulo HTTP o integración oficial.  
   - **Twilio / 360dialog / WATI**: usa el conector que tengas en Make.  

   Configuración típica:
   - **To:** `{{1.WhatsApp}}` (campo del registro Airtable)  
   - **Message template** (si usas plantillas aprobadas por Meta):

   ```
   Hola {{1.Contact Name}}, soy el equipo de VXA Agency.
   Recibimos tu consulta sobre: {{1.Challenge}}.
   ¿Tenés 10 min esta semana para una demo gratuita?
   ```

6. **Módulo 3 (opcional) — Actualizar Airtable**  
   - **Update a record**  
   - `Lead Status` → `En contacto`  
   - `Internal Note` → `WhatsApp automático enviado {{now}}`

7. **Scheduling**  
   - Escenario **ON**.  
   - Intervalo del watcher: cada 1–5 min (plan Make) o instantáneo si usas webhook Airtable → Make.

### Alternativa: Webhook de Airtable → Make (más rápido)

1. En Airtable → Automations → **When record created** → **Send webhook**.  
2. URL: webhook de Make (**Custom webhook** como trigger del escenario).  
3. Payload incluye `WhatsApp`, `Contact Name`, `Challenge`.  
4. Make recibe el JSON y envía WhatsApp sin polling.

### Importante (WhatsApp Business)

- Mensajes **iniciados por la empresa** requieren **plantillas aprobadas** en Meta (ventana 24h solo aplica si el usuario escribió primero).  
- Para el primer contacto post-formulario, usa una plantilla tipo `hello_lead_vxa` con variables: nombre, reto.  
- El número `WhatsApp` en Airtable debe coincidir con el formato que acepta tu BSP (`+27...`, `+54...`).

---

## F. Estructura del proyecto

```
crm-vxa-backend/
├── route.ts              # Lógica principal POST/GET
├── app/api/leads/route.ts # Montaje Next.js
├── lib/
│   ├── validation.ts     # API key, E.164, challenge
│   └── airtable.ts       # Cliente Airtable
├── .env.example
└── README.md
```

---

## G. Despliegue

Despliega como app Next.js (Vercel, Railway, etc.) y usa la misma ruta pública:

`POST https://crm.vxa.agency/api/leads`

Asegura las variables de entorno en el panel del hosting.
