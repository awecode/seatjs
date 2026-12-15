import { verifyOrder } from '../../utils/license'

const FAILED_REDIRECT = `/license?payment=failed&message=${encodeURIComponent('Payment failed, please try again.')}`

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const rawId = query.id
  const id = typeof rawId === 'string' ? rawId.trim() : ''

  if (!id) {
    return sendRedirect(event, FAILED_REDIRECT, 302)
  }

  const config = useRuntimeConfig(event)
  const paymentServiceUrl = String(config.paymentServiceUrl || 'https://pay.awecode.com')
  const paymentServiceApiKey = String(config.paymentServiceApiKey || '')

  if (!paymentServiceApiKey) {
    return sendRedirect(event, FAILED_REDIRECT, 302)
  }

  try {
    const result = await verifyOrder(paymentServiceUrl, paymentServiceApiKey, id)
    if (result.verified && result.fulfilled) {
      const ref = result.reference || id
      return sendRedirect(event, `/license/thank-you?ref=${encodeURIComponent(ref)}`, 302)
    }
  }
  catch (err) {
    console.error('[license/return] order verification failed:', err)
  }

  return sendRedirect(event, FAILED_REDIRECT, 302)
})
