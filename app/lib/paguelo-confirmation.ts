import { ensureDatabase } from '../../db/runtime';
import { finalizePagueloOrder } from './paguelo-finalize';
import { getPagueloTransaction, pagueloDescription } from './paguelofacil';

const checkoutKeyPattern = /^[a-z0-9_-]{1,80}$/i;
const capturedTypes = new Set(['AUTH_CAPTURE', 'CAPTURE', 'RECURRENT']);

export async function confirmPagueloPayment(reference: string, suppliedKey: string, trustedWebhook = false) {
  const transaction = await getPagueloTransaction(reference);
  const unavailable = { ok: false as const, status: 409, error: 'Aún no pudimos verificar el pago con Páguelo Fácil.' };
  if (!transaction) return { ...unavailable, error: 'Páguelo Fácil no encontró la referencia de operación consultada.' };
  if (transaction.get('status') !== '1' || transaction.get('inrevision') === 'true' ||
      !capturedTypes.has((transaction.get('txtype') || transaction.get('operationtype') || '').toUpperCase())) {
    return { ...unavailable, error: 'La operación consultada aún no figura como una captura aprobada y disponible en Páguelo Fácil.' };
  }

  const description = transaction.get('txdescription') || transaction.get('description') || '';
  const keyFromDescription = /^Reserva Bongo Outdoors \| ([a-z0-9_-]{1,80})$/i.exec(description)?.[1];
  const key = suppliedKey || keyFromDescription || transaction.get('parm_1') || '';
  if (!checkoutKeyPattern.test(key)) return unavailable;

  const db = await ensureDatabase();
  const pending = await db.prepare("SELECT payload FROM pending_payments WHERE provider='paguelo' AND reference=?")
    .bind(key).first<{payload: string}>();
  if (!pending) return unavailable;

  const checkout = JSON.parse(pending.payload) as { total?: number; linkCode?: string };
  const amount = Number(transaction.get('authamount') || transaction.get('totalpay') || transaction.get('amount'));
  const currency = transaction.get('authcurrency');
  const existing = await db.prepare("SELECT 1 FROM bookings WHERE payment_method='paguelo' AND checkout_key=? AND payment_reference=? LIMIT 1")
    .bind(key, reference).first();
  const linked = description === pagueloDescription(key) || transaction.get('parm_1') === key ||
    Boolean(existing) ||
    (checkout.linkCode && transaction.get('relatedtx') === checkout.linkCode);
  if ((!linked && !(trustedWebhook && suppliedKey === key)) || !Number.isFinite(amount) || amount <= 0 ||
      Math.round(amount * 100) !== Math.round(Number(checkout.total) * 100) ||
      (currency && !['840', 'USD', '590', 'PAB'].includes(currency.toUpperCase()))) {
    return { ...unavailable, error: 'El monto, la moneda o el vínculo de la operación no coincide con el pedido.' };
  }

  const reused = await db.prepare("SELECT 1 FROM bookings WHERE payment_method='paguelo' AND payment_reference=? AND checkout_key IS NOT ? LIMIT 1")
    .bind(reference, key).first();
  if (reused) return unavailable;
  return finalizePagueloOrder(key, reference, true);
}
