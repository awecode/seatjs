import {
  LICENSE_AMOUNT_CENTS,
  LICENSE_CURRENCY,
  generateLicensePdf,
  generateLicenseText,
  normalizeSiteOrProduct,
  verifyOrder,
  verifyWebhookSignature,
} from '../../utils/license'
import { sendLicenseEmail } from '../../utils/ses'

interface WebhookPayload {
  event?: string
  id?: string
  orderId?: string
  reference?: string
  amount?: number
  currency?: string
  status?: string
  data?: Record<string, unknown>
}

function readString(obj: Record<string, unknown> | undefined, key: string): string {
  const value = obj?.[key]
  return typeof value === 'string' ? value.trim() : ''
}

export default defineEventHandler(async (event) => {
  const rawBody = await readRawBody(event, 'utf8') ?? ''
  const signature = getHeader(event, 'x-webhook-signature')

  const config = useRuntimeConfig(event)
  const webhookSecret = String(config.paymentServiceWebhookSecret || '')

  const valid = await verifyWebhookSignature(rawBody, signature, webhookSecret)
  if (!valid) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Invalid webhook signature',
    })
  }

  let payload: WebhookPayload
  try {
    payload = JSON.parse(rawBody) as WebhookPayload
  }
  catch {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid JSON payload',
    })
  }

  if (payload.event !== 'payment_success') {
    return { ok: true, ignored: true }
  }

  const orderId = typeof payload.id === 'string' ? payload.id.trim() : ''
  if (!orderId) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Missing order id in webhook payload',
    })
  }

  const paymentServiceUrl = String(config.paymentServiceUrl || 'https://pay.awecode.com')
  const paymentServiceApiKey = String(config.paymentServiceApiKey || '')

  if (!paymentServiceApiKey) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Payment service API key is not configured',
    })
  }

  const verified = await verifyOrder(paymentServiceUrl, paymentServiceApiKey, orderId)
  if (!verified.fulfilled) {
    return { ok: true, ignored: true, reason: 'not_fulfilled' }
  }

  const mergedData: Record<string, unknown> = {
    ...(verified.data ?? {}),
    ...(payload.data ?? {}),
  }

  const email = readString(mergedData, 'email')
  const rawSiteOrProduct = readString(mergedData, 'siteOrProduct') || readString(mergedData, 'licensedDomain')

  if (!email || !rawSiteOrProduct) {
    throw createError({
      statusCode: 422,
      statusMessage: 'Missing buyer email or siteOrProduct in order data',
    })
  }

  const normalized = normalizeSiteOrProduct(rawSiteOrProduct)
  const licensedDomain = readString(mergedData, 'licensedDomain') || normalized.licensedDomain
  const licensedSlug = readString(mergedData, 'licensedSlug') || normalized.licensedSlug
  const siteOrProduct = readString(mergedData, 'siteOrProduct') || normalized.siteOrProduct

  const issuedAt = new Date().toISOString()
  const reference = verified.reference || payload.reference || orderId

  const certInfo = {
    orderId,
    reference,
    issuedAt,
    email,
    siteOrProduct,
    licensedDomain,
    licensedSlug,
    amountCents: verified.amount || LICENSE_AMOUNT_CENTS,
    currency: verified.currency || LICENSE_CURRENCY,
  }

  const textContent = generateLicenseText(certInfo)
  const pdfBytes = generateLicensePdf(certInfo)

  await sendLicenseEmail(
    {
      region: String(config.sesRegion || ''),
      accessKeyId: String(config.sesAccessKeyId || ''),
      secretAccessKey: String(config.sesSecretAccessKey || ''),
      fromEmail: String(config.sesFromEmail || ''),
    },
    {
      toEmail: email,
      domain: licensedDomain,
      slug: licensedSlug,
      textContent,
      pdfBytes,
      orderId,
      reference,
      issuedAt,
    },
  )

  return { ok: true }
})
