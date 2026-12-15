export interface SesConfig {
  region: string
  accessKeyId: string
  secretAccessKey: string
  fromEmail: string
}

export interface LicenseEmailParams {
  toEmail: string
  domain: string
  slug: string
  textContent: string
  pdfBytes: Uint8Array
  orderId: string
  reference: string
  issuedAt: string
}

const encoder = new TextEncoder()

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim()
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize)
    parts.push(String.fromCharCode(...slice))
  }
  return btoa(parts.join(''))
}

function wrapBase64(b64: string, lineLength = 76): string {
  const lines: string[] = []
  for (let i = 0; i < b64.length; i += lineLength) {
    lines.push(b64.slice(i, i + lineLength))
  }
  return lines.join('\r\n')
}

function toHex(bytes: Uint8Array): string {
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, '0')
  }
  return hex
}

async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const input = typeof data === 'string' ? encoder.encode(data) : data
  const digest = await crypto.subtle.digest('SHA-256', input)
  return toHex(new Uint8Array(digest))
}

async function hmacSha256(key: Uint8Array, message: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message))
  return new Uint8Array(sig)
}

async function getSignatureKey(
  secretAccessKey: string,
  dateStamp: string,
  region: string,
  service: string,
): Promise<Uint8Array> {
  const kDate = await hmacSha256(encoder.encode(`AWS4${secretAccessKey}`), dateStamp)
  const kRegion = await hmacSha256(kDate, region)
  const kService = await hmacSha256(kRegion, service)
  return await hmacSha256(kService, 'aws4_request')
}

function buildRawMimeMessage(config: SesConfig, params: LicenseEmailParams): string {
  const boundary = `----seatjs_${crypto.randomUUID().replace(/-/g, '')}`
  const safeFrom = sanitizeHeaderValue(config.fromEmail)
  const safeTo = sanitizeHeaderValue(params.toEmail)
  const safeDomain = sanitizeHeaderValue(params.domain)
  const safeSlug = params.slug.replace(/[^a-z0-9._-]+/gi, '-') || 'license'

  const txtFilename = `${safeSlug}-seatjs.txt`
  const pdfFilename = `${safeSlug}-seatjs.pdf`

  const bodyText = [
    'Thank you for purchasing a seatjs commercial license!',
    '',
    'Your license details:',
    `  Licensed Site / Product : ${safeDomain}`,
    `  Licensee Email          : ${safeTo}`,
    '  Packages Covered        : @seatjs/core, @seatjs/designer, @seatjs/cli (including MCP)',
    `  Order ID                : ${params.orderId}`,
    `  Reference               : ${params.reference}`,
    `  Issued Date (UTC)       : ${params.issuedAt}`,
    '  Amount Paid             : $10.00 USD (One-time, Perpetual)',
    '',
    `Attached are your commercial license certificates (${txtFilename} and ${pdfFilename}).`,
    'Keep them for your records. No license key, runtime check, or badge is required.',
    '',
    'Getting started: https://seatjs.com/docs/getting-started',
    'Venue designer:  https://seatjs.com/designer',
    '',
    'Questions? Reply to this email or write to reach@awecode.com.',
    '',
    '-- Awecode (https://seatjs.com)',
    '',
  ].join('\r\n')

  const bodyBase64 = wrapBase64(bytesToBase64(encoder.encode(bodyText)))
  const txtBase64 = wrapBase64(bytesToBase64(encoder.encode(params.textContent)))
  const pdfBase64 = wrapBase64(bytesToBase64(params.pdfBytes))

  return [
    `From: seatjs <${safeFrom}>`,
    `To: ${safeTo}`,
    `Bcc: ${safeFrom}`,
    `Subject: Commercial license of seatjs for ${safeDomain}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    bodyBase64,
    '',
    `--${boundary}`,
    `Content-Type: text/plain; charset=utf-8; name="${txtFilename}"`,
    `Content-Disposition: attachment; filename="${txtFilename}"`,
    'Content-Transfer-Encoding: base64',
    '',
    txtBase64,
    '',
    `--${boundary}`,
    `Content-Type: application/pdf; name="${pdfFilename}"`,
    `Content-Disposition: attachment; filename="${pdfFilename}"`,
    'Content-Transfer-Encoding: base64',
    '',
    pdfBase64,
    '',
    `--${boundary}--`,
    '',
  ].join('\r\n')
}

export async function sendLicenseEmail(
  config: SesConfig,
  params: LicenseEmailParams,
): Promise<{ messageId?: string }> {
  if (!config.region || !config.accessKeyId || !config.secretAccessKey || !config.fromEmail) {
    throw new Error('AWS SES is not configured (missing region, credentials, or fromEmail).')
  }

  const rawMime = buildRawMimeMessage(config, params)
  const rawBase64 = bytesToBase64(encoder.encode(rawMime))

  const payload = JSON.stringify({
    FromEmailAddress: config.fromEmail,
    Destination: {
      ToAddresses: [params.toEmail],
      BccAddresses: [config.fromEmail],
    },
    Content: {
      Raw: {
        Data: rawBase64,
      },
    },
  })

  const service = 'ses'
  const host = `email.${config.region}.amazonaws.com`
  const path = '/v2/email/outbound-emails'
  const endpoint = `https://${host}${path}`
  const contentType = 'application/json'

  const now = new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const dateStamp = amzDate.slice(0, 8)
  const payloadHash = await sha256Hex(payload)

  const canonicalHeaders = [
    `content-type:${contentType}`,
    `host:${host}`,
    `x-amz-content-sha256:${payloadHash}`,
    `x-amz-date:${amzDate}`,
  ].join('\n') + '\n'

  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date'

  const canonicalRequest = [
    'POST',
    path,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n')

  const credentialScope = `${dateStamp}/${config.region}/${service}/aws4_request`
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n')

  const signingKey = await getSignatureKey(config.secretAccessKey, dateStamp, config.region, service)
  const signature = toHex(await hmacSha256(signingKey, stringToSign))
  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': contentType,
      'X-Amz-Date': amzDate,
      'X-Amz-Content-Sha256': payloadHash,
      'Authorization': authorization,
    },
    body: payload,
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(`SES send failed (${response.status}): ${errText || response.statusText}`)
  }

  const data = await response.json().catch(() => ({})) as { MessageId?: string }
  return { messageId: data.MessageId }
}
