<script setup lang="ts">
useSeoMeta({
  title: 'License · seatjs',
  description: 'seatjs is free for noncommercial use under PolyForm Noncommercial 1.0.0. Commercial use: one-time licence per site or product. Core $10, designer $10, both $20.',
})

/*
 * TODO(payment-service): wire checkout. Same contract as zinejs, see
 * payment-service/docs/integrations/zinejs.md. Needs a seatjs.md twin there.
 *
 * 1. This form POSTs { email, siteOrProduct, product: 'core' | 'designer' | 'both' } to /api/license.
 * 2. server/api/license.post.ts creates the order server-side:
 *      POST {payment-service}/api/orders, Authorization: Bearer NUXT_PAYMENT_SERVICE_API_KEY
 *      { amount: 1000 | 1000 | 2000, currency: 'USD', reference: 'seat-<uuid>',
 *        products: [{ name: 'seatjs commercial license (<product>)', quantity: 1, amount, description: licensedDomain }],
 *        data: { email, siteOrProduct, licensedDomain, licensedSlug, product },
 *        tags: ['product:commercial-license', 'seatjs:<product>'] }
 *    Amount comes from the server, never from the browser. Omit orderId so return id and webhook orderId are the order UUID.
 *    Redirect the browser to the returned checkoutUrl.
 * 3. GET /api/license/return?id=&status= : S2S verify only, then 302 to /license/thank-you
 *    or /license?payment=failed&message=Payment failed, please try again.
 * 4. POST /api/webhooks/payment-service : verify X-Webhook-Signature (sha256=<hex>, UTF-8 secret, NUXT_PAYMENT_SERVICE_WEBHOOK_SECRET).
 *    On payment_success email {slug}-seatjs.txt + .pdf to buyer, BCC NUXT_SES_FROM_EMAIL. Ignore payment_failed.
 *    Email is webhook-only so it is never sent twice.
 * 5. Merchant admin: redirect + webhook URLs above, API key, webhook secret, PayPal/Stripe for USD.
 */
const plans = [
  { key: 'core', name: 'Core', price: 10, covers: '@seatjs/core' },
  { key: 'designer', name: 'Designer', price: 10, covers: '@seatjs/designer' },
  { key: 'both', name: 'Both', price: 20, covers: '@seatjs/core and @seatjs/designer' },
]
</script>

<template>
  <div class="wrap prose page">
    <h1>License</h1>
    <p class="lead">Free for noncommercial use. One-time payment for commercial use.</p>

    <h2>Noncommercial use</h2>
    <p>
      seatjs is source-available under the <a href="https://polyformproject.org/licenses/noncommercial/1.0.0">PolyForm Noncommercial License 1.0.0</a>.
      You can use, change and share it for any noncommercial purpose:
    </p>
    <ul>
      <li>personal projects, study, research, hobby work and testing;</li>
      <li>charities, schools, public research, public safety and health organisations, and government institutions, regardless of funding.</li>
    </ul>
    <p>Keep the licence text or its URL with any copy you distribute. The software comes as is, without warranty.</p>

    <h2>Commercial use</h2>
    <p>
      Any other use, such as selling tickets on a business site or shipping seatjs inside a paid product, needs a commercial licence.
      It is a one-time payment per site or product. It does not expire. There is no licence key, no runtime check and no badge.
    </p>
    <table>
      <thead><tr><th>Licence</th><th>Price</th><th>Covers</th></tr></thead>
      <tbody>
        <tr v-for="p in plans" :key="p.key"><td>{{ p.name }}</td><td>${{ p.price }}</td><td>{{ p.covers }}</td></tr>
      </tbody>
    </table>

    <h2>Buy a licence</h2>
    <p>
      Online checkout is coming soon. Until then, email <a href="mailto:reach@awecode.com?subject=seatjs%20commercial%20licence">reach@awecode.com</a>
      with your site or product and which licence you need, and we will send an invoice.
    </p>
  </div>
</template>

<style scoped>
.page { max-width: 760px; padding-top: 32px; }
</style>
