export const LICENSE_AMOUNT_CENTS = 1000
export const LICENSE_CURRENCY = 'USD'
export const LICENSE_PACKAGES = '@seatjs/core, @seatjs/designer, @seatjs/cli'

export interface NormalizedSiteOrProduct {
  siteOrProduct: string
  licensedDomain: string
  licensedSlug: string
}

export interface LicenseCertInfo {
  orderId: string
  reference: string
  issuedAt: string
  email: string
  siteOrProduct: string
  licensedDomain: string
  licensedSlug: string
  amountCents?: number
  currency?: string
}

export interface VerifyOrderResponse {
  id: string
  orderId?: string
  reference?: string
  amount: number
  currency: string
  status: string
  verified: boolean
  fulfilled: boolean
  verificationResult?: string
  transactionId?: string
  gateway?: string
  gatewayReference?: string
  data?: Record<string, unknown>
}

const DOMAIN_LIKE_RE = /^(?:https?:\/\/)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?:[:/?#].*)?$/i

export function normalizeSiteOrProduct(raw: string): NormalizedSiteOrProduct {
  const siteOrProduct = raw.trim().replace(/\s+/g, ' ')
  if (!siteOrProduct) {
    throw new Error('Site or product is required.')
  }

  if (!siteOrProduct.includes(' ') && DOMAIN_LIKE_RE.test(siteOrProduct)) {
    try {
      const candidate = /^https?:\/\//i.test(siteOrProduct) ? siteOrProduct : `https://${siteOrProduct}`
      const parsed = new URL(candidate)
      const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '')
      if (hostname && hostname.includes('.')) {
        const slug = hostname
          .replace(/[^a-z0-9.-]+/g, '-')
          .replace(/^[-.]+|[-.]+$/g, '') || 'license'
        return {
          siteOrProduct,
          licensedDomain: hostname,
          licensedSlug: slug,
        }
      }
    }
    catch {
      // Fall through to product name handling.
    }
  }

  const slug = siteOrProduct
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'license'

  return {
    siteOrProduct,
    licensedDomain: siteOrProduct,
    licensedSlug: slug,
  }
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null
  }
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false
  }
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a[i]! ^ b[i]!
  }
  return diff === 0
}

export async function verifyWebhookSignature(
  rawBody: string,
  header: string | undefined,
  secret: string,
): Promise<boolean> {
  if (!header || !secret) {
    return false
  }

  const prefix = 'sha256='
  if (!header.toLowerCase().startsWith(prefix)) {
    return false
  }

  const providedBytes = hexToBytes(header.slice(prefix.length).trim())
  if (!providedBytes || providedBytes.length !== 32) {
    return false
  }

  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const expectedBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody))
  const expectedBytes = new Uint8Array(expectedBuffer)

  return timingSafeEqual(providedBytes, expectedBytes)
}

export async function verifyOrder(
  baseUrl: string,
  apiKey: string,
  orderId: string,
): Promise<VerifyOrderResponse> {
  const url = `${baseUrl.replace(/\/$/, '')}/api/orders/${encodeURIComponent(orderId)}/verify`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
    },
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`Order verify failed (${response.status}): ${text || response.statusText}`)
  }

  return await response.json() as VerifyOrderResponse
}

function formatAmount(amountCents: number, currency: string): string {
  const dollars = (amountCents / 100).toFixed(2)
  return `$${dollars} ${currency}`
}

export function generateLicenseText(info: LicenseCertInfo): string {
  const amountCents = info.amountCents ?? LICENSE_AMOUNT_CENTS
  const currency = info.currency ?? LICENSE_CURRENCY
  const amountLabel = `${formatAmount(amountCents, currency)} -- One-time, Perpetual`

  return [
    '========================================================================',
    '                 SEATJS COMMERCIAL LICENSE CERTIFICATE',
    '========================================================================',
    '',
    `Certificate / Order ID : ${info.orderId}`,
    `Reference              : ${info.reference}`,
    `Issued Date (UTC)      : ${info.issuedAt}`,
    `Amount Paid            : ${amountLabel}`,
    '',
    `Licensee Email         : ${info.email}`,
    `Licensed Site/Product  : ${info.siteOrProduct}`,
    `Licensed Domain        : ${info.licensedDomain}`,
    `Packages Covered       : ${LICENSE_PACKAGES} (including MCP)`,
    '',
    'Licensor               : Awecode (https://awecode.com)',
    'Product                : seatjs (https://seatjs.com)',
    '',
    '------------------------------------------------------------------------',
    'GRANT OF LICENSE',
    '------------------------------------------------------------------------',
    '',
    'Awecode hereby grants the Licensee a perpetual, non-exclusive,',
    'worldwide, non-expiring commercial license to use, modify, and deploy',
    '@seatjs/core, @seatjs/designer, and @seatjs/cli (including MCP) for',
    'the licensed site or product named above, including its staging, test,',
    'development, and subdomain environments.',
    '',
    'This license requires no runtime license key, no phone-home check, and',
    'no watermark or attribution badge. Retain this certificate as proof of',
    'your commercial license.',
    '',
    'The software is provided "as is", without warranty of any kind, express',
    'or implied.',
    '',
    '------------------------------------------------------------------------',
    'Awecode  |  https://seatjs.com  |  reach@awecode.com',
    '========================================================================',
    '',
  ].join('\n')
}

function toWinAnsiString(input: string): string {
  return input
    .replace(/\u2014/g, '--')
    .replace(/\u2013/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00B7/g, '\xB7')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')
}

function pdfEscape(input: string): string {
  return toWinAnsiString(input)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''

  for (const word of words) {
    if (!current) {
      current = word
    }
    else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`
    }
    else {
      lines.push(current)
      current = word
    }
  }
  if (current) {
    lines.push(current)
  }
  return lines
}

function latin1ToBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length)
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xFF
  }
  return out
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0
  for (const chunk of chunks) {
    total += chunk.length
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

export function generateLicensePdf(info: LicenseCertInfo): Uint8Array {
  const amountCents = info.amountCents ?? LICENSE_AMOUNT_CENTS
  const currency = info.currency ?? LICENSE_CURRENCY
  const amountLabel = `${formatAmount(amountCents, currency)} (One-time, Perpetual)`

  const ops: string[] = []

  const drawText = (
    font: 'F1' | 'F2',
    size: number,
    x: number,
    y: number,
    text: string,
    rgb: [number, number, number],
  ) => {
    ops.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} rg`)
    ops.push(`BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${pdfEscape(text)}) Tj ET`)
  }

  const teal: [number, number, number] = [0.059, 0.463, 0.431]
  const ink: [number, number, number] = [0.086, 0.094, 0.114]
  const bodyColor: [number, number, number] = [0.22, 0.25, 0.30]
  const muted: [number, number, number] = [0.38, 0.42, 0.48]

  // Top teal accent bar (A4: 595 x 842 pt)
  ops.push(`${teal[0]} ${teal[1]} ${teal[2]} rg`)
  ops.push('0 826 595 16 re f')

  // Header brand + title
  drawText('F2', 14, 50, 782, 'SEATJS', teal)
  drawText('F2', 24, 50, 748, 'Commercial License Certificate', ink)
  drawText('F1', 10.5, 50, 728, 'Issued by Awecode for commercial use of seatjs packages', muted)

  // Header divider
  ops.push('0.86 0.88 0.90 RG 1 w 50 712 m 545 712 l S')

  // Certificate details box
  const boxX = 50
  const boxY = 448
  const boxW = 495
  const boxH = 244

  ops.push('0.969 0.973 0.976 rg')
  ops.push(`${boxX} ${boxY} ${boxW} ${boxH} re f`)
  ops.push('0.84 0.86 0.89 RG 1 w')
  ops.push(`${boxX} ${boxY} ${boxW} ${boxH} re S`)

  // Left teal stripe inside box
  ops.push(`${teal[0]} ${teal[1]} ${teal[2]} rg`)
  ops.push(`${boxX} ${boxY} 4 ${boxH} re f`)

  const siteDisplay = info.licensedDomain !== info.siteOrProduct
    ? `${info.licensedDomain} (${info.siteOrProduct})`
    : info.licensedDomain

  const rows: Array<[string, string]> = [
    ['LICENSE / ORDER ID', info.orderId],
    ['REFERENCE', info.reference],
    ['ISSUED DATE (UTC)', info.issuedAt],
    ['LICENSEE EMAIL', info.email],
    ['LICENSED SITE / PRODUCT', siteDisplay.length > 56 ? `${siteDisplay.slice(0, 53)}...` : siteDisplay],
    ['PACKAGES COVERED', LICENSE_PACKAGES],
    ['AMOUNT PAID', amountLabel],
  ]

  let rowY = boxY + boxH - 28
  for (let i = 0; i < rows.length; i++) {
    const [label, value] = rows[i]!
    drawText('F2', 8.5, boxX + 20, rowY, label, muted)
    drawText('F2', 10.5, boxX + 185, rowY, value, ink)
    if (i < rows.length - 1) {
      const lineY = rowY - 12
      ops.push(`0.89 0.90 0.92 RG 0.5 w ${boxX + 20} ${lineY} m ${boxX + boxW - 20} ${lineY} l S`)
    }
    rowY -= 33
  }

  // Grant of License section
  drawText('F2', 13, 50, 408, 'Grant of License', teal)

  const paragraphs = [
    'Awecode hereby grants the licensee named above a perpetual, non-exclusive, worldwide, non-expiring commercial license to use, modify, and deploy @seatjs/core, @seatjs/designer, and @seatjs/cli (including MCP) for the licensed site or product, including staging, test, development, and subdomain environments.',
    'This license requires no runtime license key, no phone-home check, and no watermark or attribution badge. Retain this certificate as proof of your commercial license.',
    'The software is provided "as is", without warranty of any kind, express or implied. For questions or invoice records, contact reach@awecode.com.',
  ]

  let textY = 384
  for (const para of paragraphs) {
    const lines = wrapText(para, 84)
    for (const line of lines) {
      drawText('F1', 10.5, 50, textY, line, bodyColor)
      textY -= 16
    }
    textY -= 10
  }

  // Footer divider + footer text
  ops.push('0.86 0.88 0.90 RG 0.75 w 50 86 m 545 86 l S')
  drawText('F1', 9.5, 50, 64, 'Awecode  \xB7  https://seatjs.com  \xB7  reach@awecode.com', muted)

  const streamContent = `${ops.join('\n')}\n`
  const streamBytes = latin1ToBytes(streamContent)

  const objects: Uint8Array[] = [
    latin1ToBytes('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'),
    latin1ToBytes('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n'),
    latin1ToBytes(
      '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    ),
    latin1ToBytes(
      '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    ),
    latin1ToBytes(
      '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    ),
    concatBytes([
      latin1ToBytes(`6 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`),
      streamBytes,
      latin1ToBytes('endstream\nendobj\n'),
    ]),
  ]

  const header = new Uint8Array([
    0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34, 0x0A, // %PDF-1.4\n
    0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A, // binary comment\n
  ])

  const chunks: Uint8Array[] = [header]
  const offsets: number[] = [0]
  let currentOffset = header.length

  for (const obj of objects) {
    offsets.push(currentOffset)
    chunks.push(obj)
    currentOffset += obj.length
  }

  const xrefOffset = currentOffset
  const xrefLines = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.slice(1).map(off => `${String(off).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(xrefOffset),
    '%%EOF',
    '',
  ]

  chunks.push(latin1ToBytes(xrefLines.join('\n')))
  return concatBytes(chunks)
}
