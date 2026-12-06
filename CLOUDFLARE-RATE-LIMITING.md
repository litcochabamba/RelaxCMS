# Cloudflare: rate limiting y protección de la cuota de Functions

Guía para configurar a mano en el panel de Cloudflare. Todo es del **plan gratuito**.

## Por qué importa

- Las páginas, imágenes y scripts del sitio son estáticos: **no gastan cuota**.
- Solo gastan cuota las llamadas a **`/api/*`** (Pages Functions): disponibilidad,
  reservas, comentarios, login, registro, panel de admin e integraciones.
- Plan gratuito de Workers/Pages Functions: **100.000 peticiones por día**, compartidas
  con cualquier otro Worker de la cuenta (incluido `relaxweb-keepalive`). Se reinicia a
  medianoche UTC (20:00 en Bolivia).
- El código de una Function siempre llega tarde: cuando se ejecuta, la petición ya se
  contó. Para ahorrar cuota hay que bloquear **antes**, en Cloudflare. Eso es lo que hace
  esta guía.

---

## 1. Regla de rate limiting para `/api/*` (la única que da el plan gratuito)

**Dónde:** dominio `hostalrelax.com` → **Security** → **Security rules** (o *WAF*) →
**Rate limiting rules** → **Create rule**.

| Campo                           | Valor                                                    |
|---------------------------------|----------------------------------------------------------|
| Rule name                       | `API - limite por IP`                                    |
| If incoming requests match      | Custom filter expression (ver abajo)                     |
| With the same characteristics   | **IP** (Cloudflare agrega *Data center ID* solo; déjalo) |
| When rate exceeds               | **40** requests                                          |
| Period                          | **10 seconds** (único valor del plan gratuito)           |
| Then take action                | **Block**                                                |
| For duration                    | **10 seconds** (único valor del plan gratuito)           |

**Expresión** (botón *Edit expression*):

```
(starts_with(http.request.uri.path, "/api/") and not starts_with(http.request.uri.path, "/api/integrations/"))
```

Si el editor no acepta `starts_with`, usa el constructor visual:

- Field **URI Path** · Operator **starts with** · Value `/api/`
- **And** · Field **URI Path** · Operator **does not start with** · Value `/api/integrations/`

(Si tampoco aparece *starts with*, usa **contains** `/api/` y **does not contain** `/api/integrations/`.)

### Por qué estos valores

- **40 cada 10 s por IP** = 4 por segundo sostenido. Una persona usando el sitio
  nunca llega a eso. El panel de admin dispara varias llamadas juntas al abrir el
  dashboard; 40 deja margen para eso y para varias personas del hotel detrás de la
  misma IP (mismo wifi).
- **Se excluye `/api/integrations/`**: lo llama el servidor de RelaxPMS, que ya se
  autentica con `INTEGRATIONS_API_KEY`, y no conviene cortarle una sincronización.
- Al superar el límite, Cloudflare responde **429** sin ejecutar la Function: esas
  peticiones **no gastan cuota**.

### Probar después de guardarla

1. Abre el panel de admin y navega todas las secciones: nada debería fallar.
2. **Security → Events**: filtra por la regla y confirma que no aparecen bloqueos de
   tu propia IP durante el uso normal.
3. Si aparecen bloqueos legítimos, sube a 60. Si nunca bloquea nada raro, puedes bajar a 30.

### Límite honesto de esta regla

Con el bloqueo de 10 s del plan gratuito, un atacante paciente desde **una sola IP**
todavía puede hacer unas 2 peticiones por segundo (≈170.000 por día), suficiente para
agotar la cuota. La regla frena ráfagas y bots torpes, no un ataque decidido. Para eso
están los puntos 3 y 5.

---

## 2. Cerrar la puerta trasera `*.pages.dev`

Las reglas de seguridad de tu dominio **no se aplican** a la dirección
`<proyecto>.pages.dev`. Cualquiera que la conozca se salta el rate limiting.

**Dónde:** cuenta → **Bulk Redirects** (Rules → Redirect rules → Bulk Redirects).

1. **Create bulk redirect list** → nombre `pages_dev_a_dominio`.
2. Agrega la URL:

   | Source URL | Target URL | Status | Parámetros |
   |---|---|---|---|
   | `<proyecto>.pages.dev` | `https://two.hostalrelax.com` | 301 | ✅ Preserve query string · ✅ Subpath matching · ✅ Preserve path suffix |

3. **Create bulk redirect rule** usando esa lista y guardá.
4. Prueba abriendo `https://<proyecto>.pages.dev/api/health`: tiene que redirigir al dominio.

El nombre exacto del proyecto está en **Workers & Pages** → tu proyecto.
Las redirecciones masivas se ejecutan antes que Pages: no gastan cuota.

---

## 3. Qué pasa si se agota la cuota

**Dónde:** **Workers & Pages** → tu proyecto → **Settings** → **Functions** →
*Daily request limit behavior* (o similar).

- Elige **Fail open**: si se acaba la cuota, el sitio público sigue visible (lo
  estático no depende de Functions); solo dejan de responder las llamadas a `/api/*`
  hasta medianoche UTC.
- *Fail closed* muestra una página de error en todo lo que pase por Functions.

---

## 4. Bot Fight Mode — con cuidado

**Dónde:** **Security** → **Bots** → *Bot Fight Mode*.

Desafía automáticamente a bots conocidos. **Ojo:** en el plan gratuito no se puede
excluir ninguna ruta, así que también puede bloquear las llamadas servidor-a-servidor
de RelaxPMS a `/api/integrations/`. Si lo activas, verifica enseguida que la
integración siga funcionando; si se rompe, desactívalo.

---

## 5. Botón de emergencia: Under Attack Mode

**Dónde:** dashboard del dominio → **Overview** → *Under Attack Mode* (o
**Security → Settings → Security level**).

Actívalo **solo** si ves un ataque en curso (picos en Security → Events o en las
métricas de Workers & Pages). Todo visitante pasa por una verificación de unos
segundos antes de entrar. Efectos secundarios mientras está activo:

- La integración con RelaxPMS deja de funcionar.
- Los buscadores no indexan.

Desactívalo cuando pase el ataque.

---

## 6. Si la cuota se vuelve un problema real

El plan **Workers Paid** cuesta **USD 5 por mes** e incluye 10 millones de peticiones
mensuales (después, USD 0,30 por millón). Con eso un ataque deja de tumbar la API y
pasa a costar centavos. Es la protección más efectiva para la cuota.

---

## Resumen de verificación

- [ ] Regla de rate limiting `API - limite por IP` creada y probada con el panel de admin.
- [ ] `*.pages.dev` redirige al dominio.
- [ ] Functions en **Fail open**.
- [ ] (Opcional) Bot Fight Mode probado sin romper RelaxPMS.
- [ ] Sabes dónde está *Under Attack Mode* para una emergencia.
