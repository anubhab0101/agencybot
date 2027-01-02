import * as qrcode from 'qrcode';

export interface UpiPaymentPayload {
  upiId: string;
  businessName: string;
  amount: number;
  note?: string;
}

export function buildUpiPaymentLink(payload: UpiPaymentPayload): string {
  const cleanAmount = Number(payload.amount).toFixed(2);
  const payeeName = encodeURIComponent((payload.businessName || 'Business').trim());
  const encodedNote = encodeURIComponent((payload.note || 'Payment').trim().slice(0, 60));
  return `upi://pay?pa=${encodeURIComponent(payload.upiId.trim())}&pn=${payeeName}&am=${cleanAmount}&cu=INR&tn=${encodedNote}`;
}

export async function generateUpiQrBuffer(upiLink: string): Promise<Buffer> {
  return qrcode.toBuffer(upiLink, {
    type: 'png',
    width: 480,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
}
