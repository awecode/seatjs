import {
  LICENSE_AMOUNT_CENTS,
  LICENSE_CURRENCY,
  normalizeSiteOrProduct,
} from '../utils/license'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface CreateOrderResponse {
  id: string
  reference: string
  checkoutUrl: string
}

export default defineEventHandler(async (event) => {
  const body = await readBody<{ email?: unknown, siteOrProduct?: unknown }>(event).catch(() => null)

  const email = typeof body?.email === 'string' ? body.email.trim() : ''
  const rawSiteOrProduct = typeof body?.siteOrProduct === 'string' ? body.siteOrProduct.trim() : ''

  if (!email || !EMAIL_RE.test(email) || email.length > 254) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Please enter a valid email address.',
    })
  }

  if (!rawSiteOrProduct || rawSiteOrProduct.length > 200) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Please enter your site domain or product name.',
    })
  }

  const { siteOrProduct, licensedDomain, licensedSlug } = normalizeSiteOrProduct(rawSiteOrProduct)

  const config = useRuntimeConfig(event)
  const paymentServiceUrl = String(config.paymentServiceUrl || 'https://pay.awecode.com').replace(/\/$/, '')
  const paymentServiceApiKey = String(config.paymentServiceApiKey || '')

  if (!paymentServiceApiKey) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Online checkout is not configured yet. Please email reach@awecode.com.',
    })
  }

  const reference = `seat-${crypto.randomUUID()}`

  const response = await fetch(`${paymentServiceUrl}/api/orders`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${paymentServiceApiKey}`,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify({
      amount: LICENSE_AMOUNT_CENTS,
      currency: LICENSE_CURRENCY,
      reference,
      products: [
        {
          name: 'seatjs commercial license',
          quantity: 1,
          amount: LICENSE_AMOUNT_CENTS,
          description: licensedDomain,
        },
      ],
      data: {
        email,
        siteOrProduct,
        licensedDomain,
        licensedSlug,
        product: 'all',
      },
      tags: ['product:commercial-license', 'seatjs:all'],
    }),
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    console.error('[license.post] payment-service order creation failed:', response.status, errText)
    throw createError({
      statusCode: 502,
      statusMessage: 'Could not start checkout right now. Please try again or email reach@awecode.com.',
    })
  }

  const order = await response.json() as CreateOrderResponse
  if (!order.checkoutUrl) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Checkout URL missing from payment service response.',
    })
  }

  return { checkoutUrl: order.checkoutUrl }
})
